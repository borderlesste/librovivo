import { abstainText, resolveForBook, type AiPassage, type BookKind } from "../ai";
import { guessQuestionLang } from "../ai/text";
import { one, type Queryable } from "../db";
import { AppError } from "../errors";
import { recordMetric } from "../metrics";
import { releaseQuota, reserveQuota, settleQuota, quotaSummary } from "../quota/quota";
import { fullyCovered, type Interval } from "../reading/intervals";
import { SAMPLES } from "../samples/definitions";
import { isUuid, ownedBook, type BookRow, type Ctx } from "./context";
import { readingState } from "./reading";
import { serverTranscriptionAvailable } from "./voice";

const CONTEXT_CHAR_BUDGET = 7000;
const MAX_PASSAGES = 12;
const STOP_FTS = new Set(["que", "por", "para", "the", "and", "como", "what", "why", "who", "con", "los", "las", "del", "una", "uma", "dos", "das"]);

export async function bookKind(q: Queryable, book: BookRow): Promise<BookKind> {
  if (book.is_sample && book.sample_key) return SAMPLES[book.sample_key]?.kind ?? "general";
  if (!book.category_id) return "general";
  const c = await one<{ system_key: string | null }>(q, "select system_key from categories where id = $1", [book.category_id]);
  switch (c?.system_key) {
    case "ficcion":
      return "fiction";
    case "educacion":
    case "tecnologia":
      return "manual";
    case "negocios":
    case "historia":
    case "desarrollo-personal":
      return "essay";
    default:
      return "general";
  }
}

async function ensureConversation(q: Queryable, accountId: string, bookId: string) {
  await q.query("insert into conversations(account_id, book_id) values ($1, $2) on conflict (book_id) do nothing", [accountId, bookId]);
  return (await one<{ id: string; spoilers_allowed: boolean }>(q, "select id, spoilers_allowed from conversations where book_id = $1 and account_id = $2", [bookId, accountId]))!;
}

interface Row {
  id: string;
  anchor: string;
  chapter_idx: number;
  text: string;
  start_offset: number;
  end_offset: number;
  kind: string;
}

/**
 * Pasajes autorizados para una consulta. Con «Sin spoilers» se filtra ANTES de generar:
 * solo pasajes completamente dentro de intervalos confirmados.
 */
export async function authorizedPassages(
  q: Queryable,
  book: BookRow,
  intervals: Interval[],
  spoilersAllowed: boolean,
  question: string,
  resumeOffset: number,
): Promise<Row[]> {
  const allowed = (p: Row) => p.kind !== "h" && (spoilersAllowed || fullyCovered(intervals, p.start_offset, p.end_offset));
  const words = (question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 2 && !STOP_FTS.has(w)).slice(0, 12);
  const picked = new Map<string, Row>();
  let chars = 0;
  const take = (p: Row) => {
    if (picked.has(p.id) || !allowed(p) || picked.size >= MAX_PASSAGES || chars + p.text.length > CONTEXT_CHAR_BUDGET) return;
    picked.set(p.id, p);
    chars += p.text.length;
  };

  // Libro pequeño: todo lo autorizado cabe en el contexto.
  const size = await one<{ n: number; c: number }>(q, "select count(*)::int as n, coalesce(sum(length(text)),0)::int as c from passages where book_id = $1", [book.id]);
  if ((size?.c ?? 0) <= CONTEXT_CHAR_BUDGET) {
    const all = (await q.query<Row>("select id, anchor, chapter_idx, text, start_offset, end_offset, kind from passages where book_id = $1 order by idx", [book.id])).rows;
    all.forEach(take);
    return [...picked.values()];
  }

  if (words.length) {
    const tsq = words.map((w) => `${w.replace(/[^\p{L}\p{N}]/gu, "")}:*`).join(" | ");
    const hits = (
      await q.query<Row>(
        `select id, anchor, chapter_idx, text, start_offset, end_offset, kind from passages
          where book_id = $1 and tsv @@ to_tsquery('simple', $2)
          order by ts_rank(tsv, to_tsquery('simple', $2)) desc limit 60`,
        [book.id, tsq],
      )
    ).rows;
    hits.forEach(take);
  }
  // Contexto cercano al punto de lectura (solo lo autorizado).
  const near = (
    await q.query<Row>(
      `select id, anchor, chapter_idx, text, start_offset, end_offset, kind from passages
        where book_id = $1 and start_offset < $2 order by idx desc limit 40`,
      [book.id, Math.max(1, resumeOffset)],
    )
  ).rows;
  near.forEach(take);
  return [...picked.values()].sort((a, b) => a.start_offset - b.start_offset);
}

export interface CitationDto {
  passageId: string;
  anchor: string;
  chapterIdx: number;
  excerpt: string;
}

export interface MessageDto {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "ok" | "abstained" | "error" | "unavailable";
  scope: "safe" | "unrestricted";
  viaVoice: boolean;
  /** Idioma del mensaje (para leerlo en voz alta con la voz adecuada). */
  lang: string;
  simulated?: boolean;
  /** La cuenta ya reportó esta respuesta de la IA. */
  reported?: boolean;
  createdAt: string;
  citations: CitationDto[];
}

async function messagesFor(q: Queryable, conversationId: string): Promise<MessageDto[]> {
  const rows = (await q.query<any>("select * from messages where conversation_id = $1 order by created_at, role desc", [conversationId])).rows;
  const cites = (
    await q.query<any>(
      `select c.message_id, c.ord, p.id as passage_id, p.anchor, p.chapter_idx, p.text
         from citations c join passages p on p.id = c.passage_id
        where c.message_id = any($1) order by c.ord`,
      [rows.map((r) => r.id)],
    )
  ).rows;
  const reported = (await q.query<{ message_id: string }>("select message_id from ai_reports where message_id = any($1)", [rows.map((r) => r.id)])).rows;
  const reportedIds = new Set(reported.map((r) => r.message_id));
  return rows.map((r) => ({
    id: r.id,
    reported: r.role === "assistant" ? reportedIds.has(r.id) : undefined,
    role: r.role,
    content: r.content,
    status: r.status,
    scope: r.scope,
    viaVoice: r.via_voice,
    lang: r.lang || "es",
    createdAt: new Date(r.created_at).toISOString(),
    citations: cites
      .filter((c) => c.message_id === r.id)
      .map((c) => ({ passageId: c.passage_id, anchor: c.anchor, chapterIdx: c.chapter_idx, excerpt: c.text.length > 160 ? `${c.text.slice(0, 157)}…` : c.text })),
  }));
}

export async function suggestions(q: Queryable, book: BookRow, intervals: Interval[], spoilersAllowed: boolean, lang: string): Promise<string[]> {
  const chapters = (await q.query<any>("select idx, title, start_offset, end_offset from chapters where book_id = $1 order by idx", [book.id])).rows;
  const eligible = chapters.filter((c) => spoilersAllowed || fullyCovered(intervals, c.start_offset, c.end_offset)).slice(-2).reverse();
  const kind = await bookKind(q, book);
  const out: string[] = [];
  for (const c of eligible) {
    const t = c.title;
    if (lang === "pt-BR") {
      out.push(kind === "manual" ? `Quais passos explica «${t}»?` : `O que acontece em «${t}»?`);
    } else if (lang === "fr") {
      out.push(kind === "manual" ? `Quelles étapes explique « ${t} » ?` : `Que se passe-t-il dans « ${t} » ?`);
    } else if (lang === "en") {
      out.push(kind === "manual" ? `What steps does “${t}” explain?` : `What happens in “${t}”?`);
    } else if (kind === "fiction") {
      out.push(`¿Qué ocurre en «${t}»?`, `¿Qué personajes aparecen en «${t}»?`);
    } else if (kind === "manual") {
      out.push(`¿Qué pasos explica «${t}»?`, `Resume las ideas clave de «${t}»`);
    } else if (kind === "essay") {
      out.push(`¿Qué argumento presenta «${t}»?`);
    } else {
      out.push(`¿Cuál es la idea principal de «${t}»?`);
    }
  }
  return out.slice(0, 3);
}

export interface ConversationDto {
  bookId: string;
  spoilersAllowed: boolean;
  messages: MessageDto[];
  suggestions: string[];
  ai: { available: boolean; simulated: boolean; provider?: string; message?: string; needsConsent?: boolean };
  /** null = sin límite mensual */
  quota: { questions: number | null; voiceQuestions: number | null; resetAt: string };
  /** serverTranscription: el navegador puede grabar y el servidor transcribe. La app de Android usa el reconocimiento nativo. */
  voice: { serverTranscription: boolean };
}

export async function getConversation(ctx: Ctx, accountId: string, bookId: string, uiLang = "es"): Promise<ConversationDto> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const conv = await ensureConversation(ctx.db, accountId, book.id);
  const rs = await readingState(ctx.db, book);
  const ai = await resolveForBook(ctx.db, book);
  const quota = await quotaSummary(ctx.db, accountId, ctx.now?.());
  return {
    bookId: book.id,
    spoilersAllowed: conv.spoilers_allowed,
    messages: await messagesFor(ctx.db, conv.id),
    suggestions: await suggestions(ctx.db, book, rs.intervals, conv.spoilers_allowed, uiLang),
    ai: ai.ok
      ? { available: true, simulated: ai.ai.simulated, provider: ai.ai.name }
      : { available: false, simulated: false, message: ai.message, needsConsent: ai.reason === "needs_consent" },
    quota: { questions: quota.items.questions.remaining, voiceQuestions: quota.items.voice_questions.remaining, resetAt: quota.resetAt },
    voice: { serverTranscription: serverTranscriptionAvailable(book) },
  };
}

/** Desactivar «Sin spoilers» exige confirmación explícita. */
export async function setSpoilers(ctx: Ctx, accountId: string, bookId: string, allowed: boolean, confirmed: boolean): Promise<void> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  if (allowed && !confirmed) throw new AppError("invalid_input", "Confirma que aceptas que la conversación pueda revelar el resto del libro.");
  await ensureConversation(ctx.db, accountId, book.id);
  await ctx.db.query("update conversations set spoilers_allowed = $3 where book_id = $1 and account_id = $2", [book.id, accountId, allowed]);
}

export interface AskInput {
  question?: string;
  mode?: "question" | "explain";
  selection?: { passageId: string; text: string };
  requestKey: string;
  viaVoice?: boolean;
  uiLang?: string;
}

export async function ask(ctx: Ctx, accountId: string, bookId: string, input: AskInput): Promise<MessageDto> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(input.requestKey ?? "")) throw new AppError("invalid_input", "Clave de solicitud no válida");
  const mode = input.mode === "explain" ? "explain" : "question";
  const conv = await ensureConversation(ctx.db, accountId, book.id);

  // Idempotencia: el mismo envío (doble clic, reintento de red) devuelve la misma respuesta.
  const prev = await one<{ id: string }>(ctx.db, "select id from messages where conversation_id = $1 and request_key = $2 and role = 'assistant'", [conv.id, input.requestKey]);
  if (prev) return (await messagesFor(ctx.db, conv.id)).find((m) => m.id === prev.id)!;

  const ai = await resolveForBook(ctx.db, book);
  if (!ai.ok) throw new AppError(ai.reason === "needs_consent" ? "ai_consent_required" : "ai_unavailable", ai.message);

  const rs = await readingState(ctx.db, book);
  const resumeOffset = rs.resume_anchor
    ? ((await one<{ s: number }>(ctx.db, "select start_offset as s from passages where book_id = $1 and anchor = $2", [book.id, rs.resume_anchor]))?.s ?? 0)
    : 0;

  let question = String(input.question ?? "").trim();
  let passages: Row[];
  if (mode === "explain") {
    const sel = input.selection;
    if (!sel || !isUuid(sel.passageId)) throw new AppError("invalid_input", "Selecciona un pasaje para explicarlo.");
    const p = await one<Row>(ctx.db, "select id, anchor, chapter_idx, text, start_offset, end_offset, kind from passages where book_id = $1 and id = $2", [book.id, sel.passageId]);
    if (!p) throw new AppError("not_found", "Pasaje no encontrado");
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    const selected = norm(String(sel.text ?? ""));
    if (!selected || selected.length > 1200 || !norm(p.text).includes(selected)) throw new AppError("invalid_input", "La selección no coincide con el pasaje.");
    // Solo el fragmento seleccionado que el usuario está viendo.
    passages = [{ ...p, text: selected }];
    question = question || `Explica este pasaje: «${selected.length > 140 ? `${selected.slice(0, 137)}…` : selected}»`;
  } else {
    if (question.length < 2 || question.length > 500) throw new AppError("invalid_input", "Escribe una pregunta (hasta 500 caracteres).");
    passages = await authorizedPassages(ctx.db, book, rs.intervals, conv.spoilers_allowed, question, resumeOffset);
  }
  // Al explicar, la pregunta incluye texto del libro: se responde en el idioma de la interfaz.
  const lang = mode === "explain" && !input.question ? (input.uiLang ?? "es") : guessQuestionLang(question, input.uiLang ?? "es");
  const scope = conv.spoilers_allowed ? "unrestricted" : "safe";

  const reservations: string[] = [];
  if (ai.countsQuota) {
    reservations.push((await reserveQuota(ctx.db, accountId, "questions", 1, `q:${accountId}:${input.requestKey}`, { now: ctx.now?.() })).id);
    if (input.viaVoice) {
      try {
        reservations.push((await reserveQuota(ctx.db, accountId, "voice_questions", 1, `qv:${accountId}:${input.requestKey}`, { now: ctx.now?.() })).id);
      } catch (err) {
        for (const r of reservations) await releaseQuota(ctx.db, r);
        throw err;
      }
    }
  }

  // Historial: con «Sin spoilers» se excluyen los mensajes generados con material no habilitado.
  const history = (
    await ctx.db.query<{ role: "user" | "assistant"; content: string }>(
      `select role, content from messages where conversation_id = $1 and status = 'ok' ${conv.spoilers_allowed ? "" : "and scope = 'safe'"}
        order by created_at desc limit 6`,
      [conv.id],
    )
  ).rows.reverse();

  const aiPassages: AiPassage[] = passages.map((p) => ({ id: p.id, anchor: p.anchor, chapterIdx: p.chapter_idx, text: p.text }));
  const started = Date.now();
  let result;
  try {
    result =
      aiPassages.length === 0
        ? { answer: "", citationIds: [], abstained: true, model: ai.ai.name, simulated: ai.ai.simulated }
        : await ai.ai.answer({ ctx: { sampleKey: book.sample_key ?? undefined, bookLang: book.language ?? undefined }, question, lang, mode, passages: aiPassages, history });
  } catch (err) {
    // Fallo técnico: no descuenta.
    for (const r of reservations) await releaseQuota(ctx.db, r);
    throw err;
  }

  // Verificación en servidor: cada cita pertenece a este libro y estaba autorizada en esta consulta.
  const authorized = new Set(aiPassages.map((p) => p.id));
  const citationIds = [...new Set(result.citationIds)].filter((id) => authorized.has(id));
  const abstained = result.abstained || citationIds.length === 0 || !result.answer.trim();
  const content = abstained ? abstainText(lang) : result.answer.trim();

  const message = await saveAnswer().catch(async (err: any) => {
    if (err?.code !== "23505") throw err;
    // Otra pestaña guardó la misma solicitud: se devuelve esa.
    const again = await one<{ id: string }>(ctx.db, "select id from messages where conversation_id = $1 and request_key = $2", [conv.id, input.requestKey]);
    if (!again) throw err;
    return again.id;
  });
  if (abstained) for (const r of reservations) await releaseQuota(ctx.db, r);

  await recordMetric("chat.answer", Date.now() - started, { state: abstained ? "abstained" : "ok", provider: ai.ai.name, simulated: ai.ai.simulated });
  const dto = (await messagesFor(ctx.db, conv.id)).find((m) => m.id === message)!;
  return { ...dto, simulated: result.simulated };

  function saveAnswer() {
    return ctx.db.tx(async (q) => {
    const userMsg = await one<{ id: string }>(
      q,
      "insert into messages(conversation_id, role, content, lang, scope, via_voice) values ($1, 'user', $2, $3, $4, $5) returning id",
      [conv.id, question, lang, scope, !!input.viaVoice],
    );
    const a = await one<{ id: string }>(
      q,
      `insert into messages(conversation_id, role, content, lang, scope, status, via_voice, request_key, created_at)
       values ($1, 'assistant', $2, $3, $4, $5, $6, $7, now() + interval '1 millisecond') returning id`,
      [conv.id, content, lang, scope, abstained ? "abstained" : "ok", !!input.viaVoice, input.requestKey],
    );
    if (!a || !userMsg) throw new AppError("conflict", "No se pudo guardar la respuesta");
    if (!abstained) {
      for (const [i, pid] of citationIds.entries()) {
        await q.query("insert into citations(message_id, passage_id, ord) values ($1, $2, $3)", [a.id, pid, i]);
      }
      // Solo una respuesta útil descuenta cupo.
      for (const r of reservations) await settleQuota(q, r);
    }
    return a.id;
    });
  }
}
