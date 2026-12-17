import { getDb, one, type Db, type Queryable } from "../db";
import { notFound } from "../errors";
import { getStorage, type ObjectStorage } from "../storage";

export interface Ctx {
  db: Db;
  storage: ObjectStorage;
  now?: () => Date;
}

export function defaultCtx(): Ctx {
  return { db: getDb(), storage: getStorage() };
}

export interface BookRow {
  id: string;
  account_id: string;
  status: "preparing" | "ready" | "failed";
  title: string | null;
  author: string | null;
  language: string | null;
  language_source: string | null;
  subjects: string[];
  category_id: string | null;
  category_manual: boolean;
  is_sample: boolean;
  sample_key: string | null;
  upload_key: string;
  file_key: string | null;
  file_sha256: string | null;
  cover_key: string | null;
  cover_mime: string | null;
  total_chars: number;
  error_code: string | null;
  error_message: string | null;
  created_at: Date;
  last_opened_at: Date | null;
  finished_at: Date | null;
  deleted_at: Date | null;
}

/**
 * Carga un libro verificando titularidad en el servidor. Un libro de otra cuenta
 * o eliminado responde igual que uno inexistente (no revela su existencia).
 */
export async function ownedBook(q: Queryable, accountId: string, bookId: string, opts: { requireReady?: boolean } = {}): Promise<BookRow> {
  if (!/^[0-9a-f-]{36}$/i.test(bookId)) throw notFound("Libro");
  const book = await one<BookRow>(q, "select * from books where id = $1 and account_id = $2 and deleted_at is null", [bookId, accountId]);
  if (!book) throw notFound("Libro");
  if (opts.requireReady && book.status !== "ready") throw notFound("Libro");
  return book;
}

export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
