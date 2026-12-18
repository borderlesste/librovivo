import { resolveForBook, type ActivityQuestion } from "../ai";
import { one } from "../db";
import { AppError } from "../errors";
import { recordMetric } from "../metrics";
import { releaseQuota, reserveQuota, settleQuota } from "../quota/quota";
import { fullyCovered } from "../reading/intervals";
import { bookKind } from "./chat";
import { isUuid, ownedBook, type Ctx } from "./context";
import { readingState } from "./reading";
import { isActivityReported } from "./reports";

const MAX_QUESTIONS = 3;

/** Máximo de caracteres del capítulo que se envían para crear una actividad (capítulos largos tardan demasiado). */
export const ACTIVITY_MAX_CHARS = 9000;

/** Elige pasajes repartidos por todo el capítulo hasta ACTIVITY_MAX_CHARS, en orden de lectura. */
export function selectForActivity<P extends { text: string }>(passages: P[], maxChars = ACTIVITY_MAX_CHARS): P[] {
  const total = passages.reduce((n, p) => n + p.text.length, 0);
  if (total <= maxChars) return passages;
  const picked = new Set<number>();
  let used = 0;
  const step = total / maxChars;
  // Recorre con un paso fijo para cubrir principio, medio y final del capítulo.
  for (let k = 0; k < passages.length && used < maxChars; k++) {
    const i = Math.min(passages.length - 1, Math.floor(k * step));
    if (picked.has(i)) continue;
    const len = passages[i]!.text.length;
    if (used + len > maxChars && used > 0) continue;
    picked.add(i);
    used += len;
  }
  return [...picked].sort((a, b) => a - b).map((i) => passages[i]!);
}

export interface ActivityDto {
  id: string | null;
  bookId: string;
  chapterIdx: number;
  chapterTitle: string;
  status: "ready" | "unavailable";
  message?: string;
  needsConsent?: boolean;
  simulated?: boolean;
  /** La cuenta ya reportó esta actividad generada por IA. */
  reported?: boolean;
  questions: Array<{ id: string; prompt: string; options: string[] }>;
  answers: Record<string, AnswerFeedback>;
  isLastChapter: boolean;
}

export interface AnswerFeedback {
  questionId: string;
  choice: number;
  correct: boolean;
  correctOption: number;
  explanation: string;
  passageId: string;
}

function publicQuestions(qs: ActivityQuestion[]) {
  // Nunca se envía la respuesta correcta antes de contestar.
  return qs.map((q) => ({ id: q.id, prompt: q.prompt, options: q.options }));
}

async function answersFor(ctx: Ctx, activityId: string, qs: ActivityQuestion[]): Promise<Record<string, AnswerFeedback>> {
  const rows = (await ctx.db.query<any>("select question_id, choice, correct from activity_answers where activity_id = $1", [activityId])).rows;
  const out: Record<string, AnswerFeedback> = {};
  for (const r of rows) {
    const q = qs.find((x) => x.id === r.question_id);
    if (q) out[q.id] = { questionId: q.id, choice: r.choice, correct: r.correct, correctOption: q.correct, explanation: q.explanation, passageId: q.passageId };
  }
  return out;
}

/** Ofrece la actividad tras un capítulo leído. Reabrir la misma no consume otra. */
export async function getOrCreateActivity(ctx: Ctx, accountId: string, bookId: string, chapterIdx: number, uiLang = "es"): Promise<ActivityDto> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const ch = await one<any>(ctx.db, "select idx, title, start_offset, end_offset from chapters where book_id = $1 and idx = $2", [book.id, chapterIdx]);
  if (!ch) throw new AppError("not_found", "Capítulo no encontrado");
  const count = await one<{ n: number }>(ctx.db, "select count(*)::int as n from chapters where book_id = $1", [book.id]);
  const base = { bookId: book.id, chapterIdx, chapterTitle: ch.title as string, isLastChapter: chapterIdx >= (count?.n ?? 1) - 1 };

  const existing = await one<any>(ctx.db, "select * from activities where book_id = $1 and chapter_idx = $2 and account_id = $3", [book.id, chapterIdx, accountId]);
  if (existing) {
    const qs: ActivityQuestion[] = existing.questions;
    return { ...base, id: existing.id, status: existing.status, questions: publicQuestions(qs), answers: await answersFor(ctx, existing.id, qs), reported: await isActivityReported(ctx.db, accountId, existing.id), message: existing.status === "unavailable" ? "No hay material suficiente para una actividad en este capítulo." : undefined };
  }

  const rs = await readingState(ctx.db, book);
  if (!fullyCovered(rs.intervals, ch.start_offset, ch.end_offset)) {
    throw new AppError("not_ready", "La actividad se ofrece después de leer el capítulo completo.");
  }
  const ai = await resolveForBook(ctx.db, book);
  if (!ai.ok) return { ...base, id: null, status: "unavailable", message: ai.message, needsConsent: ai.reason === "needs_consent", questions: [], answers: {} };

  const reservation = await reserveQuota(ctx.db, accountId, "activities", 1, `act:${book.id}:${chapterIdx}`, { now: ctx.now?.() });
  let questions: ActivityQuestion[];
  let simulated = ai.ai.simulated;
  try {
    const passages = (
      await ctx.db.query<any>("select id, anchor, chapter_idx, text from passages where book_id = $1 and chapter_idx = $2 and kind <> 'h' order by idx", [book.id, chapterIdx])
    ).rows.map((p) => ({ id: p.id, anchor: p.anchor, chapterIdx: p.chapter_idx, text: p.text }));
    const sent = selectForActivity(passages);
    const allowedIds = new Set(sent.map((p) => p.id));
    const res = sent.length
      ? await ai.ai.activity({ ctx: { sampleKey: book.sample_key ?? undefined }, kind: await bookKind(ctx.db, book), lang: uiLang, chapterIdx, passages: sent, maxQuestions: MAX_QUESTIONS })
      : { questions: [], simulated };
    simulated = res.simulated;
    // Solo preguntas fundamentadas en este capítulo.
    questions = res.questions.filter((q) => allowedIds.has(q.passageId) && q.correct >= 0 && q.correct < q.options.length).slice(0, MAX_QUESTIONS);
  } catch (err) {
    await releaseQuota(ctx.db, reservation.id);
    throw err;
  }

  if (questions.length === 0) {
    await releaseQuota(ctx.db, reservation.id);
    const row = await one<{ id: string }>(
      ctx.db,
      `insert into activities(account_id, book_id, chapter_idx, status, questions, lang) values ($1, $2, $3, 'unavailable', '[]', $4)
       on conflict (book_id, chapter_idx) do update set status = activities.status returning id`,
      [accountId, book.id, chapterIdx, uiLang],
    );
    return { ...base, id: row!.id, status: "unavailable", message: "No hay material suficiente para una actividad en este capítulo.", questions: [], answers: {} };
  }

  const row = await one<{ id: string; questions: ActivityQuestion[] }>(
    ctx.db,
    `insert into activities(account_id, book_id, chapter_idx, status, questions, lang) values ($1, $2, $3, 'ready', $4, $5)
     on conflict (book_id, chapter_idx) do update set status = activities.status returning id, questions`,
    [accountId, book.id, chapterIdx, JSON.stringify(questions), uiLang],
  );
  await recordMetric("activity.created", 1, { simulated });
  return { ...base, id: row!.id, status: "ready", simulated, reported: false, questions: publicQuestions(row!.questions), answers: {} };
}

/** Corrige una respuesta. La primera corrección liquida el cupo de la actividad. Idempotente por pregunta. */
export async function answerActivity(ctx: Ctx, accountId: string, activityId: string, questionId: string, choice: number): Promise<AnswerFeedback> {
  if (!isUuid(activityId)) throw new AppError("not_found", "Actividad no encontrada");
  const act = await one<any>(ctx.db, "select a.* from activities a join books b on b.id = a.book_id where a.id = $1 and a.account_id = $2 and b.deleted_at is null", [activityId, accountId]);
  if (!act || act.status !== "ready") throw new AppError("not_found", "Actividad no encontrada");
  const qs: ActivityQuestion[] = act.questions;
  const q = qs.find((x) => x.id === questionId);
  if (!q) throw new AppError("not_found", "Pregunta no encontrada");
  const c = Math.floor(Number(choice));
  if (!Number.isFinite(c) || c < 0 || c >= q.options.length) throw new AppError("invalid_input", "Opción no válida");

  if (!act.counted) {
    // Si se saltó y se liberó el cupo, la primera corrección vuelve a reservarlo.
    const r = await one<{ status: string }>(ctx.db, "select status from quota_reservations where idem_key = $1", [`act:${act.book_id}:${act.chapter_idx}`]);
    if (!r || r.status === "released") await reserveQuota(ctx.db, accountId, "activities", 1, `act:${act.book_id}:${act.chapter_idx}`, { now: ctx.now?.() });
  }

  await ctx.db.tx(async (tq) => {
    await tq.query(
      "insert into activity_answers(activity_id, question_id, choice, correct) values ($1, $2, $3, $4) on conflict do nothing",
      [act.id, q.id, c, c === q.correct],
    );
    const upd = await tq.query("update activities set counted = true where id = $1 and not counted returning id", [act.id]);
    if (upd.rowCount) {
      const r = await one<{ id: string }>(tq, "select id from quota_reservations where idem_key = $1", [`act:${act.book_id}:${act.chapter_idx}`]);
      if (r) await settleQuota(tq, r.id);
    }
  });
  const fb = (await answersFor(ctx, act.id, qs))[q.id]!;
  return fb;
}

export async function skipActivity(ctx: Ctx, accountId: string, activityId: string): Promise<void> {
  if (!isUuid(activityId)) throw new AppError("not_found", "Actividad no encontrada");
  const act = await one<any>(ctx.db, "update activities set skipped = true where id = $1 and account_id = $2 returning *", [activityId, accountId]);
  if (!act) throw new AppError("not_found", "Actividad no encontrada");
  if (!act.counted) {
    const r = await one<{ id: string }>(ctx.db, "select id from quota_reservations where idem_key = $1", [`act:${act.book_id}:${act.chapter_idx}`]);
    if (r) await releaseQuota(ctx.db, r.id);
  }
}
