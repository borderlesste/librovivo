import { getConfig, type AppConfig } from "../config";
import { one, type Queryable } from "../db";
import { FreeAiText } from "./freeai";
import { MockText } from "./mock";
import type { TextAI } from "./types";

export * from "./types";
export { FreeAiText, FREEAI_BASE_URL, FREEAI_ANNOUNCED_RPM, assertAllowedModel, isAutoRoute } from "./freeai";
export { MockText } from "./mock";

export type AiResolution =
  | { ok: true; ai: TextAI; countsQuota: boolean }
  | { ok: false; reason: "pilot_disabled" | "no_provider" | "misconfigured" | "needs_consent"; message: string };

export const CONSENT_MESSAGE =
  "Para usar la IA con tus libros necesitamos tu consentimiento: los fragmentos necesarios se envían a FreeAI y al modelo que responda.";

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
    longTimeoutMs: cfg.FREEAI_LONG_TIMEOUT_MS,
    maxConcurrency: cfg.FREEAI_MAX_CONCURRENCY,
    maxRequestsPerMinute: cfg.FREEAI_MAX_REQUESTS_PER_MINUTE,
    maxRetries: cfg.FREEAI_MAX_RETRIES,
    allowAutoRoute: cfg.FREEAI_ALLOW_AUTO_ROUTE,
    fetchImpl,
  });
}
function freeAi(cfg: AppConfig): FreeAiText {
  // Se recrea si cambia la configuración (p. ej., otro modelo): nunca se mezcla un cliente viejo.
  const k = `${cfg.FREEAI_TEXT_MODEL}|${cfg.FREEAI_ALLOW_AUTO_ROUTE}|${cfg.FREEAI_MAX_CONCURRENCY}|${cfg.FREEAI_MAX_REQUESTS_PER_MINUTE}|${(cfg.FREEAI_API_KEY ?? "").length}`;
  if (!freeai || freeaiKey !== k) {
    freeaiKey = k;
    freeai = freeAiFromConfig(cfg);
  }
  return freeai;
}

/** Condiciones del servidor para usar FreeAI con libros reales (sección 8 revisada). El consentimiento es por cuenta. */
export function realBooksBlockers(cfg: AppConfig = getConfig()): string[] {
  const out: string[] = [];
  if (!cfg.AI_REAL_BOOKS_ENABLED) out.push("AI_REAL_BOOKS_ENABLED está desactivado");
  if (cfg.AI_TEXT_PROVIDER !== "freeai") out.push("no hay proveedor real configurado (AI_TEXT_PROVIDER)");
  return out;
}

const mock = new MockText();

/**
 * Decide qué proveedor atiende un libro (sección 8 revisada, 17-12-2026):
 * - Libros de muestra (sintéticos): proveedor configurado (mock o FreeAI).
 * - Libros reales: AI_REAL_BOOKS_ENABLED=true, proveedor real y consentimiento vigente de la cuenta.
 *   Nunca respuestas simuladas ni paso a otro servicio.
 */
export function resolveTextAi(book: { is_sample: boolean }, cfg: AppConfig = getConfig(), opts: { consented?: boolean } = {}): AiResolution {
  if (!book.is_sample) {
    if (override && overrideAppliesToRealBooks) {
      if (opts.consented === false) return { ok: false, reason: "needs_consent", message: CONSENT_MESSAGE };
      return { ok: true, ai: override, countsQuota: !override.simulated };
    }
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
    if (opts.consented !== true) return { ok: false, reason: "needs_consent", message: CONSENT_MESSAGE };
  } else if (override) {
    return { ok: true, ai: override, countsQuota: !override.simulated };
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

/** ¿La cuenta aceptó el aviso de IA vigente? */
export async function hasAiConsent(q: Queryable, accountId: string, cfg: AppConfig = getConfig()): Promise<boolean> {
  const r = await one<{ ok: boolean }>(
    q,
    "select (ai_consent_at is not null and ai_consent_version = $2) as ok from accounts where id = $1",
    [accountId, cfg.AI_CONSENT_VERSION],
  );
  return !!r?.ok;
}

/** Resolución con el consentimiento de la cuenta dueña del libro (lo usan todos los servicios). */
export async function resolveForBook(q: Queryable, book: { is_sample: boolean; account_id: string }, cfg: AppConfig = getConfig()): Promise<AiResolution> {
  if (book.is_sample) return resolveTextAi(book, cfg);
  return resolveTextAi(book, cfg, { consented: await hasAiConsent(q, book.account_id, cfg) });
}
