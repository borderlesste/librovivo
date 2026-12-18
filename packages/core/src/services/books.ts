import { createHash, randomUUID } from "node:crypto";
import { getConfig, quotaLimits } from "../config";
import { one, type Queryable } from "../db";
import { parseEpub, type ParsedEpub } from "../epub/parse";
import { isPdf, parsePdf } from "../pdf/parse";
import { AppError } from "../errors";
import { cancelJobs, completeJob, enqueue, failJob, requeue, type Job } from "../jobs/queue";
import { matchCategoryFromSubjects } from "../library/grouping";
import { recordMetric } from "../metrics";
import { releaseQuota, reserveQuota, settleQuota } from "../quota/quota";
import { buildSampleEpub } from "../samples/build";
import { SAMPLES } from "../samples/definitions";
import { ownedBook, isUuid, type BookRow, type Ctx } from "./context";

/** Errores del archivo: definitivos, no se reintentan ni gastan cupo. */
const FILE_ERRORS = new Set([
  "invalid_epub",
  "drm_protected",
  "no_text",
  "too_many_files",
  "too_much_text",
  "file_too_large",
  "invalid_pdf",
  "pdf_no_text",
  "pdf_protected",
  "too_many_pages",
]);

const IMPORT_MESSAGES: Record<string, string> = {
  invalid_epub: "El archivo no es un EPUB válido.",
  drm_protected: "El EPUB tiene DRM. Solo se aceptan EPUB sin DRM.",
  no_text: "El EPUB no tiene texto extraíble (¿es un libro escaneado?).",
  too_many_files: "El EPUB contiene demasiados archivos internos.",
  too_much_text: "El libro es demasiado largo para este piloto.",
  file_too_large: "El archivo supera el tamaño máximo permitido.",
  invalid_pdf: "El archivo no es un PDF válido.",
  pdf_no_text: "Este PDF no tiene texto seleccionable (parece escaneado). Solo se admiten PDF con texto, sin escaneos.",
  pdf_protected: "Este PDF está protegido (contraseña o copia bloqueada) y no se puede importar.",
  too_many_pages: "El PDF tiene demasiadas páginas para este piloto.",
  internal: "Hubo un problema técnico al preparar el libro.",
};

export function importLimits() {
  const c = getConfig();
  return { maxBytes: c.IMPORT_MAX_BYTES, maxUncompressedBytes: c.IMPORT_MAX_UNCOMPRESSED_BYTES, maxFiles: c.IMPORT_MAX_FILES, maxTextChars: c.IMPORT_MAX_TEXT_CHARS };
}

export async function assertCategoryVisible(q: Queryable, accountId: string, categoryId: string | null | undefined): Promise<string | null> {
  if (!categoryId) return null;
  if (!isUuid(categoryId)) throw new AppError("invalid_input", "Categoría no válida");
  const cat = await one(q, "select id from categories where id = $1 and (account_id is null or account_id = $2)", [categoryId, accountId]);
  if (!cat) throw new AppError("not_found", "Categoría no encontrada");
  return categoryId;
}

export interface StartImportInput {
  bytes: Uint8Array;
  rightsConfirmed: boolean;
  categoryId?: string | null;
  /** Clave de idempotencia de la subida (generada por el cliente para reintentos). */
  uploadKey: string;
  /** Nombre original del archivo: título de respaldo para PDF sin metadatos útiles. */
  fileName?: string | null;
}

/** Valida en servidor, guarda en almacenamiento privado y encola. Reintentar con la misma clave no duplica. */
export async function startImport(ctx: Ctx, accountId: string, input: StartImportInput): Promise<BookRow> {
  if (!input.rightsConfirmed) throw new AppError("invalid_input", "Confirma que puedes usar este archivo antes de subirlo.");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.uploadKey ?? "")) throw new AppError("invalid_input", "Clave de subida no válida");
  const limits = importLimits();
  if (input.bytes.byteLength > limits.maxBytes) throw new AppError("file_too_large", IMPORT_MESSAGES.file_too_large!);
  const pdf = isPdf(input.bytes);
  const zip = input.bytes.byteLength >= 22 && input.bytes[0] === 0x50 && input.bytes[1] === 0x4b;
  if (!pdf && !zip) {
    throw new AppError("invalid_epub", "Solo se aceptan EPUB sin DRM o PDF con texto seleccionable.");
  }
  const categoryId = await assertCategoryVisible(ctx.db, accountId, input.categoryId);

  const existing = await one<BookRow>(ctx.db, "select * from books where account_id = $1 and upload_key = $2", [accountId, input.uploadKey]);
  if (existing && !existing.deleted_at) return existing;
  if (existing) throw new AppError("conflict", "Vuelve a seleccionar el archivo para importarlo de nuevo.");

  const bookId = randomUUID();
  // Límite de libros activos, serializado por cuenta.
  await ctx.db.tx(async (q) => {
    await q.query("select pg_advisory_xact_lock(hashtext($1))", [`books:${accountId}`]);
    const n = await one<{ n: number }>(
      q,
      "select count(*)::int as n from books where account_id = $1 and deleted_at is null and not is_sample and status in ('preparing','ready')",
      [accountId],
    );
    if ((n?.n ?? 0) >= quotaLimits().activeBooks) {
      throw new AppError("active_books_limit", `Puedes tener hasta ${quotaLimits().activeBooks} libros propios activos. Elimina uno para importar otro.`);
    }
  });

  const reservation = await reserveQuota(ctx.db, accountId, "imports", 1, `import:${accountId}:${input.uploadKey}`, { now: ctx.now?.() });
  const fileKey = `accounts/${accountId}/books/${bookId}/original.${pdf ? "pdf" : "epub"}`;
  const fileName = (input.fileName ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 200) || undefined;
  try {
    await ctx.storage.put(fileKey, input.bytes, pdf ? "application/pdf" : "application/epub+zip");
    const sha = createHash("sha256").update(input.bytes).digest("hex");
    return await ctx.db.tx(async (q) => {
      const book = await one<BookRow>(
        q,
        `insert into books(id, account_id, status, upload_key, file_key, file_sha256, file_bytes, category_id, category_manual, rights_confirmed_at)
         values ($1, $2, 'preparing', $3, $4, $5, $6, $7, $8, now()) returning *`,
        [bookId, accountId, input.uploadKey, fileKey, sha, input.bytes.byteLength, categoryId, categoryId !== null],
      );
      await enqueue(q, { kind: "import", accountId, bookId, key: `import:${bookId}`, payload: { reservationId: reservation.id, fileName } });
      return book!;
    });
  } catch (err) {
    await releaseQuota(ctx.db, reservation.id);
    await ctx.storage.delete(fileKey).catch(() => undefined);
    if (err instanceof AppError) throw err;
    throw new AppError("storage_error", "No se pudo guardar el archivo. Inténtalo de nuevo.");
  }
}

/** Añade un EPUB ficticio de demostración. No gasta el cupo de importación ni cuenta como libro activo. */
export async function addSampleBook(ctx: Ctx, accountId: string, sampleKey: string): Promise<BookRow> {
  const sample = SAMPLES[sampleKey];
  if (!sample) throw new AppError("not_found", "Libro de muestra no encontrado");
  const existing = await one<BookRow>(
    ctx.db,
    "select * from books where account_id = $1 and sample_key = $2 and deleted_at is null",
    [accountId, sampleKey],
  );
  if (existing) return existing;
  const bookId = randomUUID();
  const bytes = buildSampleEpub(sample);
  const fileKey = `accounts/${accountId}/books/${bookId}/original.epub`;
  await ctx.storage.put(fileKey, bytes, "application/epub+zip");
  return ctx.db.tx(async (q) => {
    const book = await one<BookRow>(
      q,
      `insert into books(id, account_id, status, upload_key, file_key, file_bytes, is_sample, sample_key, rights_confirmed_at)
       values ($1, $2, 'preparing', $3, $4, $5, true, $6, now()) returning *`,
      [bookId, accountId, `sample-${sampleKey}-${bookId.slice(0, 8)}`, fileKey, bytes.byteLength, sampleKey],
    );
    await enqueue(q, { kind: "import", accountId, bookId, key: `import:${bookId}` });
    return book!;
  });
}

async function insertParsed(q: Queryable, bookId: string, parsed: ParsedEpub) {
  // Idempotente: un reintento reemplaza lo extraído antes.
  await q.query("delete from passages where book_id = $1", [bookId]);
  await q.query("delete from chapters where book_id = $1", [bookId]);
  if (parsed.chapters.length) {
    await q.query(
      `insert into chapters(book_id, idx, title, start_offset, end_offset)
       select $1, * from unnest($2::int[], $3::text[], $4::int[], $5::int[])`,
      [bookId, parsed.chapters.map((c) => c.idx), parsed.chapters.map((c) => c.title), parsed.chapters.map((c) => c.start), parsed.chapters.map((c) => c.end)],
    );
  }
  const BATCH = 2000;
  for (let i = 0; i < parsed.passages.length; i += BATCH) {
    const ps = parsed.passages.slice(i, i + BATCH);
    await q.query(
      `insert into passages(book_id, chapter_idx, idx, anchor, kind, text, start_offset, end_offset)
       select $1, * from unnest($2::int[], $3::int[], $4::text[], $5::text[], $6::text[], $7::int[], $8::int[])`,
      [
        bookId,
        ps.map((p) => p.chapterIdx),
        ps.map((p) => p.idx),
        ps.map((p) => p.anchor),
        ps.map((p) => p.kind),
        ps.map((p) => p.text),
        ps.map((p) => p.start),
        ps.map((p) => p.end),
      ],
    );
  }
}

/** Trabajador: procesa la importación en segundo plano. */
export async function processImportJob(ctx: Ctx, job: Job): Promise<void> {
  const reservationId: string | undefined = job.payload?.reservationId;
  const book = await one<BookRow>(ctx.db, "select * from books where id = $1 and account_id = $2", [job.book_id, job.account_id]);
  if (!book || book.deleted_at) {
    if (reservationId) await releaseQuota(ctx.db, reservationId);
    await completeJob(ctx.db, job.id);
    return;
  }
  const started = Date.now();
  let parsed: ParsedEpub;
  try {
    const bytes = await ctx.storage.get(book.file_key!);
    parsed = isPdf(bytes) ? await parsePdf(bytes, importLimits(), { fileName: job.payload?.fileName }) : parseEpub(bytes, importLimits());
  } catch (err: any) {
    const code: string = err instanceof AppError ? err.code : "internal";
    const definitive = FILE_ERRORS.has(code);
    const final = definitive ? true : await failJob(ctx.db, job, code, true);
    if (final) {
      await ctx.db.tx(async (q) => {
        await q.query(
          "update books set status = 'failed', error_code = $2, error_message = $3, updated_at = now() where id = $1",
          [book.id, definitive ? code : "internal", IMPORT_MESSAGES[definitive ? code : "internal"] ?? IMPORT_MESSAGES.internal],
        );
        if (definitive) await completeJob(q, job.id);
      });
      // Un archivo malformado no deja un libro utilizable ni gasta el cupo.
      if (reservationId) await releaseQuota(ctx.db, reservationId);
      await recordMetric("import.failed", 1, { code: definitive ? code : "internal" });
    }
    return;
  }

  const coverKey = parsed.cover ? `accounts/${book.account_id}/books/${book.id}/cover` : null;
  if (parsed.cover && coverKey) await ctx.storage.put(coverKey, parsed.cover.bytes, parsed.cover.mime);

  await ctx.db.tx(async (q) => {
    const locked = await one<BookRow>(q, "select * from books where id = $1 for update", [book.id]);
    if (!locked || locked.deleted_at) return;
    await insertParsed(q, book.id, parsed);
    let categoryId = locked.category_id;
    if (!locked.category_manual && !categoryId) {
      const cats = (await q.query<{ id: string; name: string }>("select id, name from categories where account_id is null or account_id = $1", [book.account_id])).rows;
      categoryId = matchCategoryFromSubjects(parsed.subjects, cats);
    }
    await q.query(
      `update books set status = 'ready', title = $2, author = $3, language = coalesce(case when language_source = 'user' then language end, $4),
         language_source = case when language_source = 'user' then 'user' else $5 end,
         subjects = $6, category_id = $7, cover_key = $8, cover_mime = $9, total_chars = $10,
         error_code = null, error_message = null, updated_at = now()
       where id = $1`,
      [book.id, parsed.title, parsed.author ?? null, parsed.language ?? null, parsed.languageSource ?? null, parsed.subjects, categoryId, coverKey, parsed.cover?.mime ?? null, parsed.totalChars],
    );
    await q.query(
      `insert into reading_state(book_id, account_id) values ($1, $2) on conflict (book_id) do nothing`,
      [book.id, book.account_id],
    );
    // Cuenta la importación al quedar lista.
    if (reservationId) await settleQuota(q, reservationId);
    await completeJob(q, job.id);
  });
  await recordMetric("import.ready", Date.now() - started, { simulated: book.is_sample });
}

/** Reintento de una importación fallida por un problema técnico (no por el archivo). */
export async function retryImport(ctx: Ctx, accountId: string, bookId: string): Promise<BookRow> {
  const book = await ownedBook(ctx.db, accountId, bookId);
  if (book.status !== "failed") return book;
  if (book.error_code && FILE_ERRORS.has(book.error_code)) {
    throw new AppError("invalid_input", "Este archivo no se puede importar. Sube otro EPUB sin DRM o un PDF con texto.");
  }
  const reservation = book.is_sample ? undefined : await reserveQuota(ctx.db, accountId, "imports", 1, `import:${accountId}:${book.upload_key}`);
  return ctx.db.tx(async (q) => {
    const updated = await one<BookRow>(
      q,
      "update books set status = 'preparing', error_code = null, error_message = null, updated_at = now() where id = $1 returning *",
      [book.id],
    );
    // Conserva el resto de la carga (p. ej. el nombre del archivo) y renueva la reserva de cupo.
    await q.query("update jobs set payload = (payload - 'reservationId') || $2::jsonb where idempotency_key = $1", [
      `import:${book.id}`,
      JSON.stringify(reservation ? { reservationId: reservation.id } : {}),
    ]);
    await requeue(q, `import:${book.id}`);
    return updated!;
  });
}

/** Eliminar: retira el acceso enseguida y encola la purga. No reinicia el cupo usado. */
export async function deleteBook(ctx: Ctx, accountId: string, bookId: string, confirmed: boolean): Promise<void> {
  if (!confirmed) throw new AppError("invalid_input", "Confirma que quieres eliminar el libro.");
  const book = await ownedBook(ctx.db, accountId, bookId);
  const pending = await ctx.db.tx(async (q) => {
    await q.query("update books set deleted_at = now(), purge_status = 'pending', updated_at = now() where id = $1", [book.id]);
    await cancelJobs(q, { bookId: book.id });
    const open = await q.query<{ reservation_id: string }>(
      "update translations set status = 'cancelled', updated_at = now() where book_id = $1 and status in ('queued','running') returning reservation_id",
      [book.id],
    );
    await enqueue(q, { kind: "purge", accountId, bookId: book.id, key: `purge:${book.id}`, maxAttempts: 10 });
    return open.rows.map((r) => r.reservation_id).filter(Boolean);
  });
  for (const r of pending) await releaseQuota(ctx.db, r);
  const imp = await one<{ payload: any; status: string }>(ctx.db, "select payload, status from jobs where idempotency_key = $1", [`import:${book.id}`]);
  if (imp?.payload?.reservationId && book.status !== "ready") await releaseQuota(ctx.db, imp.payload.reservationId);
}

/** Trabajador: purga archivo, texto, índice, conversaciones, actividades y traducciones; verifica antes de marcar terminada. */
export async function processPurgeJob(ctx: Ctx, job: Job): Promise<void> {
  const book = await one<BookRow>(ctx.db, "select * from books where id = $1 and account_id = $2", [job.book_id, job.account_id]);
  if (!book || !book.deleted_at) {
    await completeJob(ctx.db, job.id);
    return;
  }
  try {
    for (const key of [book.file_key, book.cover_key].filter((k): k is string => !!k)) {
      await ctx.storage.delete(key);
      if (await ctx.storage.exists(key)) throw new AppError("storage_error", "El objeto sigue existiendo");
    }
  } catch (err: any) {
    await failJob(ctx.db, job, err?.code ?? "storage_error", true);
    return;
  }
  await ctx.db.tx(async (q) => {
    await q.query("delete from conversations where book_id = $1", [book.id]);
    await q.query("delete from activities where book_id = $1", [book.id]);
    await q.query("delete from translations where book_id = $1", [book.id]);
    await q.query("delete from glossary_entries where book_id = $1", [book.id]);
    await q.query("delete from reading_state where book_id = $1", [book.id]);
    await q.query("delete from passages where book_id = $1", [book.id]);
    await q.query("delete from chapters where book_id = $1", [book.id]);
    // Reportes de IA sobre este libro: se quita la copia de la respuesta; queda motivo y fecha.
    await q.query("update ai_reports set content = null, note = null where book_id = $1", [book.id]);
    const left = await one<{ n: number }>(
      q,
      `select (select count(*) from passages where book_id = $1) + (select count(*) from chapters where book_id = $1)
            + (select count(*) from conversations where book_id = $1) + (select count(*) from translations where book_id = $1) as n`,
      [book.id],
    );
    if ((left?.n ?? 0) > 0) throw new AppError("storage_error", "La purga no quedó completa");
    // Lápida sin contenido: se borran título, autor y temas.
    await q.query(
      "update books set purge_status = 'done', purged_at = now(), title = null, author = null, subjects = '{}', file_key = null, cover_key = null, file_sha256 = null where id = $1",
      [book.id],
    );
    await completeJob(q, job.id);
  });
}
