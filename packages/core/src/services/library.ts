import { one, type Queryable } from "../db";
import { AppError } from "../errors";
import { foldKey, inProgress, type LibraryBook } from "../library/grouping";
import { percent, type Interval } from "../reading/intervals";
import { quotaSummary, type QuotaSummary } from "../quota/quota";
import { isUuid, ownedBook, type Ctx } from "./context";
import { assertCategoryVisible } from "./books";

export interface CategoryDto {
  id: string;
  name: string;
  own: boolean;
  /** Clave de las categorías del sistema (ficcion, educacion…): el cliente muestra su nombre traducido. */
  systemKey: string | null;
}

export interface LibraryDto {
  books: Array<LibraryBook & { errorCode: string | null; errorMessage: string | null; hasCover: boolean; retryable: boolean }>;
  inProgress: LibraryBook[];
  categories: CategoryDto[];
  quota: QuotaSummary;
}

export async function listCategories(q: Queryable, accountId: string): Promise<CategoryDto[]> {
  const rows = (
    await q.query<{ id: string; name: string; account_id: string | null; system_key: string | null }>(
      "select id, name, account_id, system_key from categories where account_id is null or account_id = $1",
      [accountId],
    )
  ).rows;
  const collator = new Intl.Collator("es", { sensitivity: "base" });
  return rows.map((r) => ({ id: r.id, name: r.name, own: r.account_id !== null, systemKey: r.system_key })).sort((a, b) => collator.compare(a.name, b.name));
}

export async function getLibrary(ctx: Ctx, accountId: string): Promise<LibraryDto> {
  const rows = (
    await ctx.db.query<any>(
      `select b.id, b.title, b.author, b.status, b.category_id, c.name as category_name, b.is_sample, b.total_chars,
              b.last_opened_at, b.finished_at, b.error_code, b.error_message, b.cover_key is not null as has_cover,
              rs.intervals, rs.read_chars
         from books b
         left join categories c on c.id = b.category_id
         left join reading_state rs on rs.book_id = b.id
        where b.account_id = $1 and b.deleted_at is null
        order by b.created_at`,
      [accountId],
    )
  ).rows;
  const books = rows.map((r) => {
    const intervals: Interval[] = r.intervals ?? [];
    const pct = percent(intervals, r.total_chars);
    return {
      id: r.id,
      title: r.title ?? (r.status === "failed" ? "Archivo no importado" : "Preparando…"),
      author: r.author,
      categoryId: r.category_id,
      categoryName: r.category_name,
      status: r.status,
      percent: pct,
      started: !!r.last_opened_at || (r.read_chars ?? 0) > 0,
      finished: !!r.finished_at,
      lastOpenedAt: r.last_opened_at ? new Date(r.last_opened_at).toISOString() : null,
      isSample: r.is_sample,
      errorCode: r.error_code,
      errorMessage: r.error_message,
      hasCover: r.has_cover,
      retryable: r.status === "failed" && r.error_code === "internal",
    };
  });
  return {
    books,
    inProgress: inProgress(books),
    categories: await listCategories(ctx.db, accountId),
    quota: await quotaSummary(ctx.db, accountId, ctx.now?.()),
  };
}

function cleanName(name: string): string {
  const n = String(name ?? "").replace(/\s+/g, " ").trim();
  if (n.length < 2 || n.length > 40) throw new AppError("invalid_input", "El nombre debe tener entre 2 y 40 caracteres.");
  if (foldKey(n) === foldKey("Sin categoría")) throw new AppError("invalid_input", "Ese nombre está reservado.");
  return n;
}

async function assertNameFree(q: Queryable, accountId: string, name: string, exceptId?: string) {
  const all = await listCategories(q, accountId);
  if (all.some((c) => c.id !== exceptId && foldKey(c.name) === foldKey(name))) {
    throw new AppError("conflict", "Ya existe una categoría con ese nombre.");
  }
}

export async function createCategory(ctx: Ctx, accountId: string, name: string): Promise<CategoryDto> {
  const n = cleanName(name);
  return ctx.db.tx(async (q) => {
    await q.query("select pg_advisory_xact_lock(hashtext($1))", [`cats:${accountId}`]);
    await assertNameFree(q, accountId, n);
    const row = await one<{ id: string; name: string }>(q, "insert into categories(account_id, name) values ($1, $2) returning id, name", [accountId, n]);
    return { id: row!.id, name: row!.name, own: true, systemKey: null };
  });
}

async function ownCategory(q: Queryable, accountId: string, categoryId: string) {
  if (!isUuid(categoryId)) throw new AppError("not_found", "Categoría no encontrada");
  const row = await one<{ id: string }>(q, "select id from categories where id = $1 and account_id = $2", [categoryId, accountId]);
  if (!row) throw new AppError("not_found", "Categoría no encontrada");
}

export async function renameCategory(ctx: Ctx, accountId: string, categoryId: string, name: string): Promise<CategoryDto> {
  const n = cleanName(name);
  return ctx.db.tx(async (q) => {
    await q.query("select pg_advisory_xact_lock(hashtext($1))", [`cats:${accountId}`]);
    await ownCategory(q, accountId, categoryId);
    await assertNameFree(q, accountId, n, categoryId);
    await q.query("update categories set name = $3 where id = $1 and account_id = $2", [categoryId, accountId, n]);
    return { id: categoryId, name: n, own: true, systemKey: null };
  });
}

/** Al eliminar una categoría propia, sus libros pasan a «Sin categoría» sin perder progreso. */
export async function deleteCategory(ctx: Ctx, accountId: string, categoryId: string): Promise<void> {
  await ctx.db.tx(async (q) => {
    await ownCategory(q, accountId, categoryId);
    await q.query("update books set category_id = null, category_manual = true, updated_at = now() where account_id = $1 and category_id = $2", [accountId, categoryId]);
    await q.query("delete from categories where id = $1 and account_id = $2", [categoryId, accountId]);
  });
}

/** Cambio manual: prevalece sobre metadatos y reimportaciones. No toca la lectura. */
export async function setBookCategory(ctx: Ctx, accountId: string, bookId: string, categoryId: string | null): Promise<void> {
  const book = await ownedBook(ctx.db, accountId, bookId);
  const cat = await assertCategoryVisible(ctx.db, accountId, categoryId);
  await ctx.db.query("update books set category_id = $3, category_manual = true, updated_at = now() where id = $1 and account_id = $2", [book.id, accountId, cat]);
}

export async function getCover(ctx: Ctx, accountId: string, bookId: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const book = await ownedBook(ctx.db, accountId, bookId);
  if (!book.cover_key) return null;
  return { bytes: await ctx.storage.get(book.cover_key), mime: book.cover_mime ?? "image/png" };
}
