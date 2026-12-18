import { getConfig, translationPairs } from "../config";
import { resolveForBook } from "../ai";
import { wordCount } from "../ai/text";
import { checkTranslation } from "../ai/validate";
import { one } from "../db";
import { AppError } from "../errors";
import { cancelJobs, completeJob, enqueue, failJob, type Job } from "../jobs/queue";
import { recordMetric } from "../metrics";
import { quotaSummary, releaseQuota, reserveQuota, settleQuota } from "../quota/quota";
import { isUuid, ownedBook, type BookRow, type Ctx } from "./context";

export function pairSupported(source: string | null | undefined, target: string): boolean {
  if (!source || source === target) return false;
  return translationPairs().some(([s, t]) => s === source && t === target);
}

function fingerprint(book: BookRow): string {
  return book.file_sha256 ?? `sample:${book.sample_key ?? book.id}`;
}

async function chapterPassages(ctx: Ctx, bookId: string, chapterIdx: number) {
  return (
    await ctx.db.query<{ id: string; idx: number; anchor: string; text: string }>(
      "select id, idx, anchor, text from passages where book_id = $1 and chapter_idx = $2 order by idx",
      [bookId, chapterIdx],
    )
  ).rows;
}

export interface EstimateDto {
  chapterIdx: number;
  sourceLang: string | null;
  targetLang: string;
  supported: boolean;
  words: number;
  /** null = sin límite mensual */
  remainingWords: number | null;
  resetAt: string;
  fits: boolean;
  /** Si no cabe: último párrafo (índice relativo) que cabe desde el inicio. */
  suggestedRange: { start: number; end: number; words: number } | null;
  paragraphCount: number;
  existing: null | { id: string; status: string };
  aiAvailable: boolean;
  aiNeedsConsent?: boolean;
  aiProvider?: string;
  aiMessage?: string;
}

/** Indica el consumo aproximado antes de confirmar. */
export async function estimateTranslation(
  ctx: Ctx,
  accountId: string,
  bookId: string,
  chapterIdx: number,
  targetLang: string,
  range?: { start: number; end: number },
): Promise<EstimateDto> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const ps = await chapterPassages(ctx, book.id, chapterIdx);
  if (ps.length === 0) throw new AppError("not_found", "Capítulo no encontrado");
  const r = clampRange(range, ps.length);
  const slice = ps.slice(r.start, r.end + 1);
  const words = slice.reduce((n, p) => n + wordCount(p.text), 0);
  const quota = await quotaSummary(ctx.db, accountId, ctx.now?.());
  const remaining = quota.items.translation_words.remaining;
  let suggested: EstimateDto["suggestedRange"] = null;
  if (remaining !== null && words > remaining && remaining > 0) {
    let acc = 0;
    let end = r.start - 1;
    for (let i = r.start; i <= r.end; i++) {
      const w = wordCount(ps[i]!.text);
      if (acc + w > remaining) break;
      acc += w;
      end = i;
    }
    if (end >= r.start) suggested = { start: r.start, end, words: acc };
  }
  const existing = await one<{ id: string; status: string }>(
    ctx.db,
    `select id, status from translations where account_id = $1 and book_id = $2 and chapter_idx = $3 and target_lang = $4 and version = $5
       and range_start_idx = $6 and range_end_idx = $7 and status <> 'cancelled'`,
    [accountId, book.id, chapterIdx, targetLang, getConfig().TRANSLATION_VERSION, r.start, r.end],
  );
  const ai = await resolveForBook(ctx.db, book);
  return {
    chapterIdx,
    sourceLang: book.language,
    targetLang,
    supported: pairSupported(book.language, targetLang),
    words,
    remainingWords: remaining,
    resetAt: quota.resetAt,
    fits: remaining === null || words <= remaining,
    suggestedRange: suggested,
    paragraphCount: ps.length,
    existing: existing ?? null,
    aiAvailable: ai.ok,
    aiNeedsConsent: !ai.ok && ai.reason === "needs_consent",
    aiProvider: ai.ok ? ai.ai.name : undefined,
    aiMessage: ai.ok ? undefined : ai.message,
  };
}

function clampRange(range: { start: number; end: number } | undefined, n: number) {
  const start = Math.max(0, Math.min(n - 1, Math.floor(Number(range?.start ?? 0)) || 0));
  const endRaw = range?.end === undefined ? n - 1 : Math.floor(Number(range.end));
  const end = Math.max(start, Math.min(n - 1, Number.isFinite(endRaw) ? endRaw : n - 1));
  return { start, end };
}

export interface TranslationDto {
  id: string;
  status: string;
  chapterIdx: number;
  targetLang: string;
  wordsPlanned: number;
  wordsUsed: number;
  partial: boolean;
  errorMessage: string | null;
}

function toDto(t: any, paragraphCount?: number): TranslationDto {
  return {
    id: t.id,
    status: t.status,
    chapterIdx: t.chapter_idx,
    targetLang: t.target_lang,
    wordsPlanned: t.words_planned,
    wordsUsed: t.words_used,
    partial: t.status === "partial" || t.range_start_idx > 0 || (paragraphCount !== undefined && t.range_end_idx < paragraphCount - 1),
    errorMessage: t.error_message,
  };
}

/** Reserva palabras al confirmar y encola. Reabrir o reintentar la misma traducción no cuenta otra vez. */
export async function requestTranslation(
  ctx: Ctx,
  accountId: string,
  bookId: string,
  input: { chapterIdx: number; targetLang: string; range?: { start: number; end: number } },
): Promise<TranslationDto> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  if (!pairSupported(book.language, input.targetLang)) {
    throw new AppError("pair_unsupported", "Esta combinación de idiomas todavía no está disponible. Puedes leer el original.");
  }
  const ai = await resolveForBook(ctx.db, book);
  if (!ai.ok) throw new AppError(ai.reason === "needs_consent" ? "ai_consent_required" : "ai_unavailable", ai.message);
  const ps = await chapterPassages(ctx, book.id, input.chapterIdx);
  if (ps.length === 0) throw new AppError("not_found", "Capítulo no encontrado");
  const r = clampRange(input.range, ps.length);
  const version = getConfig().TRANSLATION_VERSION;
  const fp = fingerprint(book);

  const existing = await one<any>(
    ctx.db,
    `select * from translations where account_id = $1 and book_fingerprint = $2 and book_id = $3 and chapter_idx = $4 and target_lang = $5
       and version = $6 and range_start_idx = $7 and range_end_idx = $8 and status <> 'cancelled'`,
    [accountId, fp, book.id, input.chapterIdx, input.targetLang, version, r.start, r.end],
  );
  if (existing && existing.status !== "error") return toDto(existing, ps.length);

  const words = ps.slice(r.start, r.end + 1).reduce((n, p) => n + wordCount(p.text), 0);
  const reservationKey = `tr:${accountId}:${book.id}:${input.chapterIdx}:${input.targetLang}:${version}:${r.start}-${r.end}`;
  const reservation = ai.countsQuota ? await reserveQuota(ctx.db, accountId, "translation_words", Math.max(1, words), reservationKey, { now: ctx.now?.() }) : undefined;

  try {
    return await ctx.db.tx(async (q) => {
      let row: any;
      if (existing) {
        row = await one(q, "update translations set status = 'queued', error_message = null, reservation_id = $2, updated_at = now() where id = $1 returning *", [
          existing.id,
          reservation?.id ?? null,
        ]);
      } else {
        row = await one(
          q,
          `insert into translations(account_id, book_id, book_fingerprint, chapter_idx, source_lang, target_lang, version, range_start_idx, range_end_idx, status, words_planned, reservation_id)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'queued', $10, $11) returning *`,
          [accountId, book.id, fp, input.chapterIdx, book.language, input.targetLang, version, r.start, r.end, words, reservation?.id ?? null],
        );
      }
      const key = `translate:${row.id}`;
      await enqueue(q, { kind: "translate", accountId, bookId: book.id, key, payload: { translationId: row.id } });
      await q.query("update jobs set status = 'queued', attempts = 0, run_after = now() where idempotency_key = $1 and status in ('failed','done')", [key]);
      return toDto(row, ps.length);
    });
  } catch (err) {
    if (reservation) await releaseQuota(ctx.db, reservation.id);
    throw err;
  }
}

export async function getTranslation(ctx: Ctx, accountId: string, translationId: string): Promise<TranslationDto> {
  if (!isUuid(translationId)) throw new AppError("not_found", "Traducción no encontrada");
  const t = await one<any>(
    ctx.db,
    "select t.* from translations t join books b on b.id = t.book_id where t.id = $1 and t.account_id = $2 and b.deleted_at is null",
    [translationId, accountId],
  );
  if (!t) throw new AppError("not_found", "Traducción no encontrada");
  const n = await one<{ n: number }>(ctx.db, "select count(*)::int as n from passages where book_id = $1 and chapter_idx = $2", [t.book_id, t.chapter_idx]);
  return toDto(t, n?.n);
}

export async function cancelTranslation(ctx: Ctx, accountId: string, translationId: string): Promise<void> {
  if (!isUuid(translationId)) throw new AppError("not_found", "Traducción no encontrada");
  const t = await one<any>(
    ctx.db,
    "update translations set status = 'cancelled', updated_at = now() where id = $1 and account_id = $2 and status in ('queued','running') returning *",
    [translationId, accountId],
  );
  if (!t) return;
  await cancelJobs(ctx.db, { key: `translate:${t.id}` });
  if (t.reservation_id) await releaseQuota(ctx.db, t.reservation_id);
}

/** Trabajador: traduce por grupos acotados de párrafos; los fallidos quedan en original y etiquetados. */
export async function processTranslateJob(ctx: Ctx, job: Job): Promise<void> {
  const t = await one<any>(ctx.db, "select * from translations where id = $1 and account_id = $2", [job.payload?.translationId, job.account_id]);
  const book = t ? await one<BookRow>(ctx.db, "select * from books where id = $1", [t.book_id]) : undefined;
  if (!t || !book || book.deleted_at || t.status === "cancelled") {
    if (t?.reservation_id) await releaseQuota(ctx.db, t.reservation_id);
    await completeJob(ctx.db, job.id);
    return;
  }
  // Se vuelve a comprobar al procesar: si el usuario retiró el consentimiento, no se envía nada.
  const ai = await resolveForBook(ctx.db, book);
  if (!ai.ok) {
    await ctx.db.query("update translations set status = 'error', error_message = $2, updated_at = now() where id = $1", [t.id, ai.message]);
    if (t.reservation_id) await releaseQuota(ctx.db, t.reservation_id);
    await completeJob(ctx.db, job.id);
    return;
  }
  await ctx.db.query("update translations set status = 'running', updated_at = now() where id = $1", [t.id]);
  const ps = (await chapterPassages(ctx, book.id, t.chapter_idx)).slice(t.range_start_idx, t.range_end_idx + 1);
  const done = new Set(
    (await ctx.db.query<{ passage_id: string }>("select passage_id from passage_translations where translation_id = $1 and status = 'ok'", [t.id])).rows.map((r) => r.passage_id),
  );
  const glossary = (
    await ctx.db.query<{ source_term: string; target_term: string }>(
      "select source_term, target_term from glossary_entries where book_id = $1 and account_id = $2 and target_lang = $3",
      [book.id, t.account_id, t.target_lang],
    )
  ).rows.map((g) => ({ source: g.source_term, target: g.target_term }));
  const batch = Math.max(1, getConfig().TRANSLATION_BATCH_PARAGRAPHS);
  const started = Date.now();
  const pending = ps.filter((p) => !done.has(p.id));
  try {
    for (let i = 0; i < pending.length; i += batch) {
      // Cancelación o borrado durante la cola.
      const cur = await one<{ status: string; deleted: boolean }>(
        ctx.db,
        "select t.status, b.deleted_at is not null as deleted from translations t join books b on b.id = t.book_id where t.id = $1",
        [t.id],
      );
      if (!cur || cur.status === "cancelled" || cur.deleted) {
        if (t.reservation_id) await releaseQuota(ctx.db, t.reservation_id);
        await completeJob(ctx.db, job.id);
        return;
      }
      const group = pending.slice(i, i + batch);
      const res = await ai.ai.translate({
        ctx: { sampleKey: book.sample_key ?? undefined },
        sourceLang: t.source_lang,
        targetLang: t.target_lang,
        items: group.map((p) => ({ id: p.id, anchor: p.anchor, text: p.text })),
        glossary,
      });
      const byId = new Map(res.items.map((x) => [x.id, x.text]));
      for (const p of group) {
        const out = byId.get(p.id);
        const ok = checkTranslation(p.text, out, glossary).ok;
        await ctx.db.query(
          `insert into passage_translations(translation_id, passage_id, text, status) values ($1, $2, $3, $4)
           on conflict (translation_id, passage_id) do update set text = excluded.text, status = excluded.status`,
          [t.id, p.id, ok ? out!.trim() : null, ok ? "ok" : "failed"],
        );
      }
    }
  } catch (err: any) {
    const final = await failJob(ctx.db, job, err?.code ?? "error", true);
    if (final) await finalize(true);
    else await ctx.db.query("update translations set status = 'queued', updated_at = now() where id = $1 and status = 'running'", [t.id]);
    return;
  }
  await finalize(false);

  async function finalize(errored: boolean) {
    const rows = (await ctx.db.query<{ passage_id: string; status: string }>("select passage_id, status from passage_translations where translation_id = $1", [t.id])).rows;
    const okIds = new Set(rows.filter((r) => r.status === "ok").map((r) => r.passage_id));
    const used = ps.filter((p) => okIds.has(p.id)).reduce((n, p) => n + wordCount(p.text), 0);
    const status = okIds.size === 0 ? "error" : okIds.size === ps.length ? "available" : "partial";
    await ctx.db.tx(async (q) => {
      await q.query("update translations set status = $2, words_used = $3, error_message = $4, updated_at = now() where id = $1", [
        t.id,
        status,
        used,
        status === "error" ? "No se pudo traducir este tramo. Puedes reintentar más tarde." : status === "partial" ? "Algunos pasajes quedaron en el idioma original." : null,
      ]);
      // Solo se liquidan las palabras de tramos útiles guardados; el resto se libera.
      if (t.reservation_id && used > 0) await settleQuota(q, t.reservation_id, used);
      if (!errored) await completeJob(q, job.id);
    });
    if (t.reservation_id && used === 0) await releaseQuota(ctx.db, t.reservation_id);
    await recordMetric("translation.done", Date.now() - started, { state: status, pair: `${t.source_lang}>${t.target_lang}`, provider: ai.ok ? ai.ai.name : "none" });
    await recordMetric("translation.words", used, { pair: `${t.source_lang}>${t.target_lang}` });
  }
}

export async function listGlossary(ctx: Ctx, accountId: string, bookId: string, targetLang: string) {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  return (
    await ctx.db.query<{ source_term: string; target_term: string }>(
      "select source_term, target_term from glossary_entries where book_id = $1 and account_id = $2 and target_lang = $3 order by source_term",
      [book.id, accountId, targetLang],
    )
  ).rows.map((r) => ({ source: r.source_term, target: r.target_term }));
}

export async function upsertGlossary(ctx: Ctx, accountId: string, bookId: string, targetLang: string, source: string, target: string) {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const s = String(source ?? "").trim();
  const t = String(target ?? "").trim();
  if (!s || !t || s.length > 80 || t.length > 80) throw new AppError("invalid_input", "Término no válido");
  await ctx.db.query(
    `insert into glossary_entries(account_id, book_id, target_lang, source_term, target_term) values ($1, $2, $3, $4, $5)
     on conflict (book_id, target_lang, source_term) do update set target_term = excluded.target_term`,
    [accountId, book.id, targetLang, s, t],
  );
}

export async function deleteGlossary(ctx: Ctx, accountId: string, bookId: string, targetLang: string, source: string) {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  await ctx.db.query("delete from glossary_entries where book_id = $1 and account_id = $2 and target_lang = $3 and source_term = $4", [book.id, accountId, targetLang, source]);
}

export async function reportTranslation(ctx: Ctx, accountId: string, translationId: string, passageId: string, reason: string) {
  if (!isUuid(translationId) || !isUuid(passageId)) throw new AppError("not_found", "Traducción no encontrada");
  const t = await one<any>(ctx.db, "select id, book_id from translations where id = $1 and account_id = $2", [translationId, accountId]);
  if (!t) throw new AppError("not_found", "Traducción no encontrada");
  const p = await one(ctx.db, "select id from passages where id = $1 and book_id = $2", [passageId, t.book_id]);
  if (!p) throw new AppError("not_found", "Pasaje no encontrado");
  const r = ["nombres", "cifras", "negacion", "incompleto", "otro"].includes(reason) ? reason : "otro";
  await ctx.db.query("insert into translation_reports(account_id, translation_id, passage_id, reason) values ($1, $2, $3, $4)", [accountId, t.id, passageId, r]);
  await recordMetric("translation.report", 1, { code: r });
}
