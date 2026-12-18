import { getConfig } from "../config";
import { one, type Queryable } from "../db";
import { AppError, notFound } from "../errors";
import { recordMetric } from "../metrics";
import { isUuid, type Ctx } from "./context";

/**
 * Reportar respuestas generadas por IA (política de Google Play sobre contenido generado por IA).
 * Cubre las respuestas de la conversación y las actividades; las traducciones tienen su propio
 * reporte por pasaje (translation_reports).
 *
 * Se guarda una copia de lo reportado para poder revisarlo aunque el lector borre la conversación.
 * Esa copia se borra si se elimina el libro o la cuenta; el reporte queda solo con motivo y fecha.
 */

export const AI_REPORT_REASONS = ["offensive", "dangerous", "sexual", "incorrect", "spoiler", "other"] as const;
export type AiReportReason = (typeof AI_REPORT_REASONS)[number];
export type AiReportTarget = "chat_message" | "activity";

const MAX_NOTE = 500;
const MAX_CONTENT = 8000;

export interface AiReportInput {
  target: unknown;
  id: unknown;
  reason: unknown;
  note?: unknown;
}

export interface AiReportDto {
  id: string;
  target: AiReportTarget;
  reason: AiReportReason;
  createdAt: string;
}

function parseReason(v: unknown): AiReportReason {
  if (typeof v === "string" && (AI_REPORT_REASONS as readonly string[]).includes(v)) return v as AiReportReason;
  throw new AppError("invalid_input", "Elige un motivo para el reporte.");
}

function parseNote(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (s.length > MAX_NOTE) throw new AppError("invalid_input", `La nota admite hasta ${MAX_NOTE} caracteres.`);
  return s || null;
}

export async function reportAiResponse(ctx: Ctx, accountId: string, input: AiReportInput): Promise<AiReportDto> {
  const target = input.target;
  if (target !== "chat_message" && target !== "activity") throw new AppError("invalid_input", "Solo se pueden reportar respuestas de la conversación o actividades.");
  if (!isUuid(input.id)) throw new AppError("not_found", target === "activity" ? "Actividad no encontrada" : "Respuesta no encontrada");
  const reason = parseReason(input.reason);
  const note = parseNote(input.note);

  let bookId: string;
  let content: string;
  if (target === "chat_message") {
    // Solo respuestas de la IA, de un libro propio que no esté eliminado.
    const m = await one<{ content: string; book_id: string }>(
      ctx.db,
      `select m.content, c.book_id from messages m
         join conversations c on c.id = m.conversation_id
         join books b on b.id = c.book_id
        where m.id = $1 and c.account_id = $2 and m.role = 'assistant' and b.deleted_at is null`,
      [input.id, accountId],
    );
    if (!m) throw new AppError("not_found", "Respuesta no encontrada");
    bookId = m.book_id;
    content = m.content;
  } else {
    const a = await one<{ questions: Array<{ prompt: string; options: string[]; explanation?: string }>; book_id: string }>(
      ctx.db,
      `select a.questions, a.book_id from activities a join books b on b.id = a.book_id
        where a.id = $1 and a.account_id = $2 and b.deleted_at is null`,
      [input.id, accountId],
    );
    if (!a) throw new AppError("not_found", "Actividad no encontrada");
    bookId = a.book_id;
    content = (a.questions ?? [])
      .map((q, i) => `${i + 1}. ${q.prompt}\n   - ${(q.options ?? []).join("\n   - ")}${q.explanation ? `\n   Explicación: ${q.explanation}` : ""}`)
      .join("\n");
  }

  const col = target === "chat_message" ? "message_id" : "activity_id";
  const row = await one<{ id: string; created_at: Date }>(
    ctx.db,
    `insert into ai_reports(account_id, book_id, target_kind, ${col}, reason, note, content, provider)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (account_id, ${col}) where ${col} is not null
     do update set reason = excluded.reason, note = excluded.note, status = 'open'
     returning id, created_at`,
    [accountId, bookId, target, input.id, reason, note, content.slice(0, MAX_CONTENT), getConfig().AI_TEXT_PROVIDER],
  );
  await recordMetric("ai_report", 1, { op: target, code: reason });
  return { id: row!.id, target, reason, createdAt: new Date(row!.created_at).toISOString() };
}

/** IDs de mensajes que esta cuenta ya reportó (para marcar el botón como «Reportada»). */
export async function reportedMessageIds(q: Queryable, accountId: string, messageIds: string[]): Promise<Set<string>> {
  if (!messageIds.length) return new Set();
  const rows = (await q.query<{ message_id: string }>("select message_id from ai_reports where account_id = $1 and message_id = any($2)", [accountId, messageIds])).rows;
  return new Set(rows.map((r) => r.message_id));
}

export async function isActivityReported(q: Queryable, accountId: string, activityId: string): Promise<boolean> {
  return !!(await one(q, "select 1 from ai_reports where account_id = $1 and activity_id = $2", [accountId, activityId]));
}

/** Para revisión del equipo (CLI). Nunca se expone por la API pública. */
export async function listAiReports(q: Queryable, opts: { status?: "open" | "reviewed"; limit?: number } = {}) {
  return (
    await q.query<{ id: string; target_kind: string; reason: string; note: string | null; content: string | null; provider: string | null; status: string; created_at: Date }>(
      `select id, target_kind, reason, note, content, provider, status, created_at from ai_reports
        where ($1::text is null or status = $1) order by created_at desc limit $2`,
      [opts.status ?? null, Math.min(500, opts.limit ?? 50)],
    )
  ).rows;
}

export async function markAiReportReviewed(q: Queryable, reportId: string): Promise<void> {
  if (!isUuid(reportId)) throw notFound("Reporte");
  await q.query("update ai_reports set status = 'reviewed' where id = $1", [reportId]);
}
