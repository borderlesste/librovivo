import { getConfig, type AppConfig } from "../config";
import { FreeAiText } from "./freeai";
import { MockText } from "./mock";
import type { TextAI } from "./types";

export * from "./types";
export { FreeAiText, FREEAI_BASE_URL, assertAllowedModel } from "./freeai";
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
function freeAi(cfg: AppConfig): FreeAiText {
  if (!freeai) {
    freeai = new FreeAiText({
      apiKey: cfg.FREEAI_API_KEY ?? "",
      model: cfg.FREEAI_TEXT_MODEL ?? "",
      timeoutMs: cfg.FREEAI_TIMEOUT_MS,
      maxConcurrency: cfg.FREEAI_MAX_CONCURRENCY,
      maxRequestsPerMinute: cfg.FREEAI_MAX_REQUESTS_PER_MINUTE,
      maxRetries: cfg.FREEAI_MAX_RETRIES,
    });
  }
  return freeai;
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
