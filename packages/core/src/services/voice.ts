import { getConfig } from "../config";
import { AppError } from "../errors";
import { recordMetric } from "../metrics";
import { quotaSummary } from "../quota/quota";
import { resolveForBook } from "../ai";
import { ownedBook, type Ctx } from "./context";

export interface Transcriber {
  readonly name: string;
  readonly simulated: boolean;
  transcribe(audio: Uint8Array, opts: { mime: string; langHint: string; sampleKey?: string }): Promise<{ text: string }>;
}

const DEMO_QUESTIONS: Record<string, string> = {
  "isla-faros": "¿Por qué subió Mara al faro?",
  "primer-huerto": "¿Cuántas horas de sol necesita un huerto?",
};

/** Doble de demostración: no procesa el audio; solo devuelve una pregunta de ejemplo para los libros de muestra. */
export class MockTranscriber implements Transcriber {
  readonly name = "mock";
  readonly simulated = true;
  async transcribe(_audio: Uint8Array, opts: { sampleKey?: string }) {
    const text = opts.sampleKey ? DEMO_QUESTIONS[opts.sampleKey] : undefined;
    if (!text) throw new AppError("transcription_unavailable", "La transcripción no está disponible para este libro durante el piloto. Puedes escribir tu pregunta.");
    return { text };
  }
}

let override: Transcriber | undefined;
export function setTranscriberForTests(t: Transcriber | undefined) {
  override = t;
}

function transcriber(): Transcriber | undefined {
  if (override) return override;
  return getConfig().TRANSCRIPTION_PROVIDER === "mock" ? new MockTranscriber() : undefined;
}

/**
 * Si el navegador puede preguntar por voz subiendo el audio para transcribirlo en el servidor.
 * La demostración (mock) solo sirve para los libros de muestra. En la app de Android no se usa:
 * el reconocimiento es el nativo del teléfono y el audio no llega a Libro Vivo.
 */
export function serverTranscriptionAvailable(book: { sample_key?: string | null }): boolean {
  const t = transcriber();
  if (!t) return false;
  return t.simulated ? !!book.sample_key : true;
}

/**
 * Transcribe una pregunta grabada (máx. 30 s). El audio se procesa en memoria y no se guarda.
 * Siempre se devuelve el texto para que el usuario lo revise antes de enviarlo.
 */
export async function transcribeQuestion(
  ctx: Ctx,
  accountId: string,
  bookId: string,
  input: { audio: Uint8Array; mime: string; durationMs: number; uiLang?: string },
): Promise<{ text: string; simulated: boolean }> {
  const book = await ownedBook(ctx.db, accountId, bookId, { requireReady: true });
  const cfg = getConfig();
  if (!/^audio\/[a-z0-9.+-]+(;.*)?$/i.test(input.mime ?? "")) throw new AppError("invalid_input", "Formato de audio no admitido.");
  if (input.audio.byteLength === 0) throw new AppError("invalid_input", "No se recibió audio.");
  if (input.audio.byteLength > cfg.VOICE_MAX_BYTES || !(input.durationMs > 0) || input.durationMs > cfg.VOICE_MAX_SECONDS * 1000 + 500) {
    throw new AppError("invalid_input", `La pregunta por voz puede durar hasta ${cfg.VOICE_MAX_SECONDS} segundos.`);
  }
  const t = transcriber();
  if (!t) throw new AppError("transcription_unavailable", "La transcripción no está disponible. Puedes escribir tu pregunta.");
  const ai = await resolveForBook(ctx.db, book);
  if (!ai.ok && ai.reason === "needs_consent") throw new AppError("ai_consent_required", ai.message);
  if (ai.ok && ai.countsQuota) {
    const q = await quotaSummary(ctx.db, accountId, ctx.now?.());
    const left = (r: number | null) => (r === null ? Infinity : r);
    if (left(q.items.voice_questions.remaining) <= 0 || left(q.items.questions.remaining) <= 0) {
      throw new AppError("quota_exceeded", "Agotaste las preguntas por voz de este mes. Puedes seguir escribiendo si te quedan preguntas.", 429, {
        resource: "voice_questions",
        resetAt: q.resetAt,
      });
    }
  }
  const started = Date.now();
  try {
    const { text } = await t.transcribe(input.audio, { mime: input.mime, langHint: input.uiLang ?? "es", sampleKey: book.sample_key ?? undefined });
    await recordMetric("voice.transcribed", Date.now() - started, { provider: t.name, simulated: t.simulated });
    return { text: text.slice(0, 500), simulated: t.simulated };
  } catch (err: any) {
    await recordMetric("voice.error", 1, { provider: t.name, code: err?.code ?? "error" });
    throw err;
  } finally {
    // El audio bruto no se almacena: se descarta la referencia.
    input.audio = new Uint8Array();
  }
}
