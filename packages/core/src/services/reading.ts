import { getConfig, translationPairs } from "../config";
import { one, type Queryable } from "../db";
import { LANG_NAMES } from "../epub/lang";
import { AppError } from "../errors";
import { addInterval, chapterState, coveredLength, fullyCovered, percent, type ChapterState, type Interval } from "../reading/intervals";
import { recordMetric } from "../metrics";
import { ownedBook, type BookRow, type Ctx } from "./context";

export interface ReadingState {
  resume_anchor: string | null;
  intervals: Interval[];
  read_chars: number;
  reached_end: boolean;
  view_lang: string | null;
}

export async function readingState(q: Queryable, book: BookRow): Promise<ReadingState> {
  const rs = await one<ReadingState>(q, "select resume_anchor, intervals, read_chars, reached_end, view_lang from reading_state where book_id = $1", [book.id]);
  return rs ?? { resume_anchor: null, intervals: [], read_chars: 0, reached_end: false, view_lang: null };
}

export interface ChapterDto {
  idx: number;
  title: string;
  start: number;
  end: number;
  state: ChapterState;
}

export interface BookDetailDto {
  id: string;
  title: string;
  author: string | null;
  language: string | null;
  languageSource: string | null;
  languageName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  isSample: boolean;
  hasCover: boolean;
  percent: number;
  finished: boolean;
  reachedEnd: boolean;
  totalChars: number;
  resumeAnchor: string | null;
  resumeChapter: number;
  viewLang: string | null;
  chapters: ChapterDto[];
  translationTargets: string[];
}

export async function getBookDetail(ctx: Ctx, accountId: string, bookId: string): Promise<BookDetailDto> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const rs = await readingState(ctx.db, book);
  const chapters = (await ctx.db.query<any>("select idx, title, start_offset, end_offset from chapters where book_id = $1 order by idx", [book.id])).rows;
  let resumeChapter = 0;
  if (rs.resume_anchor) {
    const p = await one<{ chapter_idx: number }>(ctx.db, "select chapter_idx from passages where book_id = $1 and anchor = $2", [book.id, rs.resume_anchor]);
    resumeChapter = p?.chapter_idx ?? 0;
  }
  const cat = book.category_id ? await one<{ name: string }>(ctx.db, "select name from categories where id = $1", [book.category_id]) : undefined;
  return {
    id: book.id,
    title: book.title ?? "Sin título",
    author: book.author,
    language: book.language,
    languageSource: book.language_source,
    languageName: book.language ? (LANG_NAMES[book.language] ?? book.language) : null,
    categoryId: book.category_id,
    categoryName: cat?.name ?? null,
    isSample: book.is_sample,
    hasCover: !!book.cover_key,
    percent: percent(rs.intervals, book.total_chars),
    finished: !!book.finished_at,
    reachedEnd: rs.reached_end,
    totalChars: book.total_chars,
    resumeAnchor: rs.resume_anchor,
    resumeChapter,
    viewLang: rs.view_lang,
    chapters: chapters.map((c) => ({
      idx: c.idx,
      title: c.title,
      start: c.start_offset,
      end: c.end_offset,
      state: chapterState(rs.intervals, c.start_offset, c.end_offset, !!rs.resume_anchor && c.idx === resumeChapter),
    })),
    translationTargets: book.language ? translationPairs().filter(([s]) => s === book.language).map(([, t]) => t) : [],
  };
}

export interface PassageDto {
  id: string;
  anchor: string;
  kind: "h" | "p" | "li" | "quote";
  text: string;
  start: number;
  end: number;
  translated?: { text: string | null; status: "ok" | "failed" };
}

export interface ChapterContentDto {
  chapter: { idx: number; title: string; start: number; end: number };
  chapterCount: number;
  passages: PassageDto[];
  translation: null | {
    id: string;
    targetLang: string;
    status: string;
    partial: boolean;
    rangeStart: number;
    rangeEnd: number;
  };
}

/** Contenido de un capítulo (texto plano saneado) con la capa de traducción del idioma pedido, si existe. */
export async function getChapterContent(ctx: Ctx, accountId: string, bookId: string, chapterIdx: number, viewLang?: string | null): Promise<ChapterContentDto> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const ch = await one<any>(ctx.db, "select idx, title, start_offset, end_offset from chapters where book_id = $1 and idx = $2", [book.id, chapterIdx]);
  if (!ch) throw new AppError("not_found", "Capítulo no encontrado");
  const count = await one<{ n: number }>(ctx.db, "select count(*)::int as n from chapters where book_id = $1", [book.id]);
  const passages = (
    await ctx.db.query<any>(
      "select id, anchor, kind, text, start_offset, end_offset from passages where book_id = $1 and chapter_idx = $2 order by idx",
      [book.id, chapterIdx],
    )
  ).rows.map<PassageDto>((p) => ({ id: p.id, anchor: p.anchor, kind: p.kind, text: p.text, start: p.start_offset, end: p.end_offset }));

  let translation: ChapterContentDto["translation"] = null;
  if (viewLang && viewLang !== book.language) {
    const t = await one<any>(
      ctx.db,
      `select * from translations where account_id = $1 and book_id = $2 and chapter_idx = $3 and target_lang = $4 and version = $5
         and status <> 'cancelled' order by (status in ('available','partial')) desc, updated_at desc limit 1`,
      [accountId, book.id, chapterIdx, viewLang, getConfig().TRANSLATION_VERSION],
    );
    if (t) {
      const rows = (await ctx.db.query<any>("select passage_id, text, status from passage_translations where translation_id = $1", [t.id])).rows;
      const byId = new Map(rows.map((r) => [r.passage_id, r]));
      for (const p of passages) {
        const r = byId.get(p.id);
        if (r) p.translated = { text: r.text, status: r.status };
      }
      translation = {
        id: t.id,
        targetLang: t.target_lang,
        status: t.status,
        partial: t.status === "partial" || t.range_start_idx > 0 || t.range_end_idx < passages.length - 1,
        rangeStart: t.range_start_idx,
        rangeEnd: t.range_end_idx,
      };
    }
  }
  return { chapter: { idx: ch.idx, title: ch.title, start: ch.start_offset, end: ch.end_offset }, chapterCount: count?.n ?? 0, passages, translation };
}

async function anchorInBook(q: Queryable, bookId: string, anchor: string) {
  if (typeof anchor !== "string" || anchor.length > 40) throw new AppError("invalid_input", "Ancla no válida");
  const p = await one<{ chapter_idx: number; start_offset: number }>(q, "select chapter_idx, start_offset from passages where book_id = $1 and anchor = $2", [bookId, anchor]);
  if (!p) throw new AppError("invalid_input", "Ancla no válida");
  return p;
}

/** Guarda el punto de reanudación (referencia al pasaje, nunca número de página). */
export async function saveResume(ctx: Ctx, accountId: string, bookId: string, input: { anchor: string; atEnd?: boolean; viewLang?: string | null }): Promise<void> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const p = await anchorInBook(ctx.db, book.id, input.anchor);
  await ctx.db.tx(async (q) => {
    await q.query(
      `insert into reading_state(book_id, account_id, resume_anchor, resume_offset, reached_end, view_lang)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (book_id) do update set resume_anchor = excluded.resume_anchor, resume_offset = excluded.resume_offset,
         reached_end = reading_state.reached_end or excluded.reached_end,
         view_lang = coalesce($6, reading_state.view_lang), updated_at = now()`,
      [book.id, accountId, input.anchor, p.start_offset, !!input.atEnd, input.viewLang === undefined ? null : input.viewLang],
    );
    await q.query("update books set last_opened_at = now() where id = $1", [book.id]);
  });
}

export async function setViewLang(ctx: Ctx, accountId: string, bookId: string, lang: string | null): Promise<void> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  await ctx.db.query(
    `insert into reading_state(book_id, account_id, view_lang) values ($1, $2, $3)
     on conflict (book_id) do update set view_lang = excluded.view_lang, updated_at = now()`,
    [book.id, accountId, lang],
  );
}

export interface ProgressDto {
  percent: number;
  readChars: number;
  chapterRead: boolean;
  finished: boolean;
}

/**
 * Confirma un intervalo leído en el flujo normal (al avanzar desde una página visualizada).
 * El intervalo debe estar dentro de un único capítulo; se une sin contar dos veces.
 */
export async function confirmRead(ctx: Ctx, accountId: string, bookId: string, input: { start: number; end: number }): Promise<ProgressDto> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const start = Math.floor(Number(input.start));
  const end = Math.floor(Number(input.end));
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > book.total_chars) {
    throw new AppError("invalid_input", "Intervalo no válido");
  }
  const ch = await one<{ idx: number; start_offset: number; end_offset: number }>(
    ctx.db,
    "select idx, start_offset, end_offset from chapters where book_id = $1 and start_offset <= $2 and end_offset >= $3",
    [book.id, start, end],
  );
  if (!ch) throw new AppError("invalid_input", "El intervalo debe pertenecer a un solo capítulo");

  const result = await ctx.db.tx(async (q) => {
    await q.query(`insert into reading_state(book_id, account_id) values ($1, $2) on conflict (book_id) do nothing`, [book.id, accountId]);
    const rs = await one<{ intervals: Interval[] }>(q, "select intervals from reading_state where book_id = $1 for update", [book.id]);
    const intervals = addInterval(rs?.intervals ?? [], [start, end], book.total_chars);
    const readChars = coveredLength(intervals);
    await q.query("update reading_state set intervals = $2, read_chars = $3, updated_at = now() where book_id = $1", [book.id, JSON.stringify(intervals), readChars]);
    const finished = readChars >= book.total_chars;
    if (finished && !book.finished_at) await q.query("update books set finished_at = now() where id = $1", [book.id]);
    return {
      percent: percent(intervals, book.total_chars),
      readChars,
      chapterRead: fullyCovered(intervals, ch.start_offset, ch.end_offset),
      finished,
    };
  });
  if (result.chapterRead) await recordMetric("reading.chapter_confirmed", 1, { simulated: book.is_sample });
  return result;
}

/** Búsqueda dentro del libro. Saltar a un resultado no confirma lectura. */
export async function searchInBook(ctx: Ctx, accountId: string, bookId: string, query: string): Promise<Array<{ anchor: string; chapterIdx: number; snippet: string }>> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const q = String(query ?? "").trim().slice(0, 100);
  if (q.length < 2) return [];
  const rows = (
    await ctx.db.query<any>(
      `select anchor, chapter_idx, text from passages where book_id = $1 and text ilike '%' || $2 || '%' escape '\\' order by idx limit 30`,
      [book.id, q.replace(/[\\%_]/g, (m) => `\\${m}`)],
    )
  ).rows;
  return rows.map((r) => {
    const i = r.text.toLowerCase().indexOf(q.toLowerCase());
    const from = Math.max(0, i - 40);
    return { anchor: r.anchor, chapterIdx: r.chapter_idx, snippet: (from > 0 ? "…" : "") + r.text.slice(from, i + q.length + 60) + (i + q.length + 60 < r.text.length ? "…" : "") };
  });
}

/** Ubicación de un pasaje (para abrir una cita sin mover el punto de reanudación). */
export async function locatePassage(ctx: Ctx, accountId: string, bookId: string, passageId: string) {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const p = await one<any>(ctx.db, "select id, anchor, chapter_idx from passages where book_id = $1 and id = $2", [book.id, passageId]);
  if (!p) throw new AppError("not_found", "Pasaje no encontrado");
  return { anchor: p.anchor as string, chapterIdx: p.chapter_idx as number };
}

export async function setBookLanguage(ctx: Ctx, accountId: string, bookId: string, lang: string): Promise<void> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(lang)) throw new AppError("invalid_input", "Idioma no válido");
  await ctx.db.query("update books set language = $2, language_source = 'user', updated_at = now() where id = $1", [book.id, lang]);
}
