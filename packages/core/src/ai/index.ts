import { getConfig, type AppConfig } from "../config";
import { FreeAiText } from "./freeai";
import { MockText } from "./mock";
import type { TextAI } from "./types";

export * from "./types";
export { FreeAiText, FREEAI_BASE_URL, FREEAI_ANNOUNCED_RPM, assertAllowedModel, isAutoRoute } from "./freeai";
export { MockText } from "./mock";

export type AiResolution =
  | { ok: true; ai: TextAI; countsQuota: boolean }
  | { ok: false; reason: "pilot_disabled" | "no_provider" | "misconfigured"; message: string };

let override: TextAI | undefined;
let overrideAppliesToRealBooks = false;

/** Inyección para pruebas: un doble que se comporta como proveedor real. */
export function setTextAiForTests(ai: TextAI | undefined, opts: { realBooks?: boolean } = {}) {
  override = ai;
  overrideAppliesToRealBooks = !!opts.realBooks;
}

let freeai: FreeAiText | undefined;
let freeaiKey = "";
export function freeAiFromConfig(cfg: AppConfig, fetchImpl?: typeof fetch): FreeAiText {
  return new FreeAiText({
    apiKey: cfg.FREEAI_API_KEY ?? "",
    model: cfg.FREEAI_TEXT_MODEL ?? "",
    timeoutMs: cfg.FREEAI_TIMEOUT_MS,
    maxConcurrency: cfg.FREEAI_MAX_CONCURRENCY,
    maxRequestsPerMinute: cfg.FREEAI_MAX_REQUESTS_PER_MINUTE,
    maxRetries: cfg.FREEAI_MAX_RETRIES,
    fetchImpl,
  });
}
function freeAi(cfg: AppConfig): FreeAiText {
  // Se recrea si cambia la configuración (p. ej., otro modelo): nunca se mezcla un cliente viejo.
  const k = `${cfg.FREEAI_TEXT_MODEL}|${cfg.FREEAI_MAX_CONCURRENCY}|${cfg.FREEAI_MAX_REQUESTS_PER_MINUTE}|${(cfg.FREEAI_API_KEY ?? "").length}`;
  if (!freeai || freeaiKey !== k) {
    freeaiKey = k;
    freeai = freeAiFromConfig(cfg);
  }
  return freeai;
}

/** Condiciones de la sección 8 que deben constar antes de enviar libros reales a FreeAI. */
export function realBooksBlockers(cfg: AppConfig = getConfig()): string[] {
  const out: string[] = [];
  if (!cfg.AI_REAL_BOOKS_ENABLED) out.push("AI_REAL_BOOKS_ENABLED está desactivado");
  if (cfg.AI_TEXT_PROVIDER !== "freeai") out.push("no hay proveedor real configurado (AI_TEXT_PROVIDER)");
  if (!/^\d{4}-\d{2}-\d{2}\b/.test(cfg.FREEAI_TERMS_CONFIRMED.trim())) {
    out.push("falta FREEAI_TERMS_CONFIRMED: confirmación escrita de términos de FreeAI y del proveedor efectivo (FreeAI no publica términos de servicio)");
  }
  if (!cfg.FREEAI_MODEL_NO_TRAINING_CONFIRMED) out.push("falta FREEAI_MODEL_NO_TRAINING_CONFIRMED: el modelo no debe estar marcado «May train on prompts»");
  return out;
}

const mock = new MockText();

/**
 * Decide qué proveedor atiende un libro (sección 8):
 * - Libros de muestra (sintéticos): proveedor configurado (mock o FreeAI).
 * - Libros reales: solo si AI_REAL_BOOKS_ENABLED=true y hay proveedor real. Nunca fallback ni respuestas simuladas.
 */
export function resolveTextAi(book: { is_sample: boolean }, cfg: AppConfig = getConfig()): AiResolution {
  if (override && (book.is_sample || overrideAppliesToRealBooks)) return { ok: true, ai: override, countsQuota: !override.simulated };
  if (!book.is_sample) {
    if (!cfg.AI_REAL_BOOKS_ENABLED) {
      return {
        ok: false,
        reason: "pilot_disabled",
        message: "Durante el piloto, las funciones de IA solo están activas para los libros de muestra. Tu lectura y tu biblioteca funcionan con normalidad.",
      };
    }
    if (cfg.AI_TEXT_PROVIDER !== "freeai") {
      return { ok: false, reason: "no_provider", message: "No hay un proveedor de IA configurado para tus libros." };
    }
    // Aunque el interruptor esté activo, sin las confirmaciones no se envía ningún libro real (ni por «consentimiento»).
    if (realBooksBlockers(cfg).length > 0) {
      return {
        ok: false,
        reason: "pilot_disabled",
        message: "Las funciones de IA para tus libros aún no están habilitadas: faltan verificaciones del proveedor. Tu lectura y tu biblioteca funcionan con normalidad.",
      };
    }
  }
  if (cfg.AI_TEXT_PROVIDER === "freeai") {
    try {
      return { ok: true, ai: freeAi(cfg), countsQuota: true };
    } catch (err: any) {
      return { ok: false, reason: "misconfigured", message: err?.message ?? "Proveedor de IA mal configurado." };
    }
  }
  return { ok: true, ai: mock, countsQuota: false };
}
