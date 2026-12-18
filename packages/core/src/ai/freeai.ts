import { AppError } from "../errors";
import { recordMetric } from "../metrics";
import { checkTranslation, extractJson, normalizeActivity, normalizeAnswer, normalizeTranslation } from "./validate";

const FORMAT_RETRY = "IMPORTANTE: tu respuesta anterior no se pudo leer. Responde ÚNICAMENTE con el objeto JSON pedido, sin texto antes ni después, sin markdown y con las claves exactas indicadas.";
import { activitySystem, answerSystem, passagesBlock, refMap, translateSystem } from "./prompts";
import type {
  ActivityRequest,
  ActivityResult,
  AnswerRequest,
  AnswerResult,
  TextAI,
  TranslateRequest,
  TranslateResult,
} from "./types";

/**
 * Políticas publicadas por FreeAI (revisión del 17-12-2026, www.freeai.com, /models y /privacy):
 * - No hay términos de servicio publicados; el uso comercial no está tratado.
 * - El proveedor gratuito que responde recibe el contenido enviado; algunos pueden entrenar con él.
 * - Las rutas automáticas eligen un modelo con capacidad y cambian a otro cuando se agota.
 * - Límite anunciado: hasta 100 solicitudes por minuto por cuenta. "Do not paste secrets"; no para menores de 13.
 * Prueba con el token del proyecto (17-12-2026): la API rechaza los modelos con nombre («is not on the free list.
 * Use auto/coding:free»), así que la sección 8 revisada permite la ruta automática con FREEAI_ALLOW_AUTO_ROUTE=true.
 * Se mantiene: URL fija, sin pasar a otro servicio, sin datos de cuenta ni secretos en las solicitudes,
 * y registro (agregado) del modelo que respondió cada vez.
 */

/** URL base fija (sección 8). No se acepta otra desde configuración. */
export const FREEAI_BASE_URL = "https://www.freeai.com/api/v1";

/** Límite por cuenta anunciado por FreeAI. El tope configurado siempre queda por debajo. */
export const FREEAI_ANNOUNCED_RPM = 100;

/**
 * Rutas que eligen o cambian el modelo por su cuenta: auto/…, auto:…, auto, kilo-auto/…, openrouter/free|auto,
 * y cualquier segmento "auto". Ninguna es válida para lectura ni traducción.
 */
export function isAutoRoute(model: string): boolean {
  const m = model.trim().toLowerCase();
  if (!m) return true;
  if (/^openrouter\/(free|auto)(\b|$)/.test(m)) return true;
  return m.split(/[/:@]/).some((seg) => seg === "auto" || seg.endsWith("-auto") || seg.startsWith("auto-"));
}

export function assertAllowedModel(model: string | undefined, opts: { allowAutoRoute?: boolean } = {}): string {
  if (!model || !model.trim()) {
    throw new AppError("ai_unavailable", "FREEAI_TEXT_MODEL es obligatorio: elige un modelo de texto multilingüe explícito del catálogo de FreeAI.");
  }
  if (isAutoRoute(model) && !opts.allowAutoRoute) {
    throw new AppError(
      "ai_unavailable",
      `El modelo «${model}» es una ruta automática de FreeAI (cambia de modelo y de proveedor). Para permitirla según la sección 8 revisada, define FREEAI_ALLOW_AUTO_ROUTE=true.`,
    );
  }
  if (model.length > 200 || /\s/.test(model)) throw new AppError("ai_unavailable", "FREEAI_TEXT_MODEL no es un identificador válido.");
  return model.trim();
}

export interface FreeAiOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** Plazo para operaciones largas (actividades y traducción); por defecto el triple de timeoutMs. */
  longTimeoutMs?: number;
  maxConcurrency: number;
  maxRequestsPerMinute: number;
  maxRetries: number;
  /** Permite rutas automáticas (sección 8 revisada). */
  allowAutoRoute?: boolean;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

class Limiter {
  private active = 0;
  private waiters: Array<() => void> = [];
  private stamps: number[] = [];
  constructor(
    private readonly concurrency: number,
    private readonly perMinute: number,
  ) {}
  async acquire(): Promise<void> {
    if (this.active >= this.concurrency) await new Promise<void>((r) => this.waiters.push(r));
    this.active++;
    const now = Date.now();
    this.stamps = this.stamps.filter((t) => now - t < 60_000);
    if (this.stamps.length >= this.perMinute) {
      this.release();
      throw new AppError("rate_limited", "El servicio de IA está ocupado. Intenta de nuevo en un minuto.");
    }
    this.stamps.push(now);
  }
  release() {
    this.active = Math.max(0, this.active - 1);
    this.waiters.shift()?.();
  }
}

/** Mensaje y código para cada respuesta HTTP no exitosa del proveedor. */
/**
 * Motivo que da FreeAI en una respuesta de error, saneado: sin tokens ni cabeceras, una línea, máx. 240 caracteres.
 * Va en details (consola y validador); al lector solo se le muestra el mensaje genérico.
 */
export async function providerMessage(res: Response): Promise<string> {
  let raw = "";
  try {
    raw = (await res.text()).slice(0, 4000);
  } catch {
    return "";
  }
  let msg = raw;
  try {
    const j: any = JSON.parse(raw);
    msg = String(j?.error?.message ?? j?.message ?? j?.detail ?? j?.error ?? raw);
  } catch {
    /* texto plano */
  }
  return msg
    .replace(/fai_[A-Za-z0-9_\-.]+/g, "fai_***")
    .replace(/Bearer\s+\S+/gi, "Bearer ***")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

function httpError(status: number, detail = ""): AppError {
  const details = detail ? { providerStatus: status, providerMessage: detail } : { providerStatus: status };
  if (status === 401 || status === 403) return new AppError("ai_provider_error", "FreeAI rechazó el token del servidor (revisa FREEAI_API_KEY).", 502, details);
  if (status === 404) return new AppError("ai_provider_error", "El modelo configurado no está disponible en FreeAI (la disponibilidad de modelos cambia).", 502, details);
  if (status === 400 || status === 422) return new AppError("ai_provider_error", "FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL).", 502, details);
  if (status === 429) return new AppError("rate_limited", "FreeAI está limitando las solicitudes. Inténtalo en un minuto.", 429, details);
  return new AppError("ai_provider_error", "El proveedor de IA no está disponible ahora.", 502, details);
}

export interface ChatOutcome {
  content: string;
  /** Modelo que FreeAI declara en la respuesta. */
  model: string;
}

export class FreeAiText implements TextAI {
  readonly name = "freeai";
  readonly simulated = false;
  readonly model: string;
  /** "auto": FreeAI elige y cambia el modelo; "fixed": se exige el modelo configurado en cada respuesta. */
  readonly routing: "auto" | "fixed";
  private readonly limiter: Limiter;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: FreeAiOptions) {
    this.model = assertAllowedModel(opts.model, { allowAutoRoute: opts.allowAutoRoute });
    this.routing = isAutoRoute(this.model) ? "auto" : "fixed";
    if (!opts.apiKey) throw new AppError("ai_unavailable", "Falta FREEAI_API_KEY en los secretos del servidor.");
    const rpm = Math.max(1, Math.min(opts.maxRequestsPerMinute, FREEAI_ANNOUNCED_RPM - 1));
    this.limiter = new Limiter(Math.max(1, opts.maxConcurrency), rpm);
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /**
   * Llama a chat completions. Reintentos acotados (429/5xx) respetando Retry-After; nunca cambia de modelo ni de servicio.
   * Si la respuesta declara otro modelo (o no declara ninguno), se descarta, salvo en el sondeo de validación.
   */
  async chat(system: string, user: string, op: string, opts: { allowModelMismatch?: boolean } = {}): Promise<ChatOutcome> {
    let attempt = 0;
    let timeoutRetried = false;
    const limit = op === "activity" || op === "translate" ? (this.opts.longTimeoutMs ?? this.opts.timeoutMs * 3) : this.opts.timeoutMs;
    for (;;) {
      await this.limiter.acquire();
      const started = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), limit);
      let status = 0;
      try {
        const res = await this.fetchImpl(`${FREEAI_BASE_URL}/chat/completions`, {
          method: "POST",
          signal: ctrl.signal,
          headers: { "content-type": "application/json", authorization: `Bearer ${this.opts.apiKey}` },
          body: JSON.stringify({
            model: this.model,
            temperature: 0.2,
            stream: false,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          }),
        });
        status = res.status;
        if ((res.status === 429 || res.status >= 500) && attempt < this.opts.maxRetries) {
          attempt++;
          const retryAfter = Number.parseFloat(res.headers.get("retry-after") ?? "");
          await recordMetric("ai.retry", 1, { op, provider: "freeai", status: res.status });
          await this.sleep(Number.isFinite(retryAfter) ? Math.min(retryAfter * 1000, 20_000) : 500 * 2 ** attempt);
          continue;
        }
        if (!res.ok) throw httpError(res.status, await providerMessage(res));
        const json: any = await res.json().catch(() => {
          throw new AppError("ai_invalid_output", "FreeAI devolvió una respuesta que no es JSON.");
        });
        const observed = String(json?.model ?? "");
        if (this.routing === "auto") {
          // Ruta automática: el modelo puede variar; se registra cuál respondió (etiqueta corta, nunca contenido).
          await recordMetric("ai.auto_route_model", 1, { op, provider: "freeai", model: observed || "(ninguno)" });
        } else if (observed !== this.model) {
          await recordMetric("ai.model_mismatch", 1, { op, provider: "freeai", model: observed || "(ninguno)" });
          if (!opts.allowModelMismatch) throw new AppError("ai_provider_error", "La respuesta no proviene del modelo autorizado; no se usa.");
        }
        const content = json?.choices?.[0]?.message?.content;
        if (typeof content !== "string" || !content.trim()) throw new AppError("ai_invalid_output", "Respuesta de IA sin contenido.");
        await recordMetric("ai.latency_ms", Date.now() - started, { op, provider: "freeai", model: observed });
        await recordMetric("ai.tokens", Number(json?.usage?.total_tokens ?? 0), { op, provider: "freeai", model: observed });
        return { content, model: observed };
      } catch (err: any) {
        if (err?.name === "AbortError") {
          // Un solo reintento por tiempo agotado: con la ruta automática, otra solicitud suele caer en un modelo más rápido.
          if (!timeoutRetried && attempt < this.opts.maxRetries) {
            timeoutRetried = true;
            attempt++;
            await recordMetric("ai.retry", 1, { op, provider: "freeai", status: "timeout" });
            continue;
          }
          await recordMetric("ai.error", 1, { op, provider: "freeai", code: "timeout" });
          throw new AppError("ai_provider_error", "El proveedor de IA tardó demasiado.");
        }
        if (err instanceof AppError) {
          await recordMetric("ai.error", 1, { op, provider: "freeai", code: err.code, status });
          throw err;
        }
        await recordMetric("ai.error", 1, { op, provider: "freeai", code: "network" });
        throw new AppError("ai_provider_error", "No se pudo contactar al proveedor de IA.");
      } finally {
        clearTimeout(timer);
        this.limiter.release();
      }
    }
  }

  /** Lista de modelos si el endpoint compatible /models existe (FreeAI no lo documenta). */
  async listModels(): Promise<{ available: boolean; ids: string[]; status: number }> {
    const res = await this.fetchImpl(`${FREEAI_BASE_URL}/models`, { headers: { authorization: `Bearer ${this.opts.apiKey}` } }).catch(() => null);
    if (!res) return { available: false, ids: [], status: 0 };
    if (!res.ok) return { available: false, ids: [], status: res.status };
    const json: any = await res.json().catch(() => ({}));
    const ids = (Array.isArray(json?.data) ? json.data : []).map((m: any) => String(m?.id ?? "")).filter(Boolean);
    return { available: true, ids, status: res.status };
  }

  /**
   * Pide al modelo y lee su JSON. Si el formato no sirve, repite UNA vez con un recordatorio estricto
   * (con la ruta automática suele responder otro modelo). Luego, error claro y sin cobrar cupo.
   */
  private async chatParsed<T>(system: string, user: string, op: string, parse: (raw: unknown) => T, failMessage: string): Promise<{ value: T; model: string }> {
    for (let i = 0; ; i++) {
      const { content, model } = await this.chat(i === 0 ? system : `${system}\n${FORMAT_RETRY}`, user, op);
      try {
        return { value: parse(extractJson(content)), model };
      } catch {
        await recordMetric("ai.invalid_output", 1, { op, provider: "freeai", model: model || "(ninguno)", attempt: i + 1 });
        if (i >= 1) throw new AppError("ai_invalid_output", failMessage);
      }
    }
  }

  async answer(req: AnswerRequest): Promise<AnswerResult> {
    const byRef = refMap(req.passages);
    const history = req.history
      .slice(-6)
      .map((m) => `${m.role === "user" ? "Lector" : "Asistente"}: ${m.content}`)
      .join("\n");
    const user = [passagesBlock(byRef), history ? `\nConversación previa:\n${history}` : "", `\nPregunta del lector:\n${req.question}`].join("\n");
    const { value: parsed, model } = await this.chatParsed(answerSystem(req.lang, req.mode), user, "answer", normalizeAnswer, "La IA respondió con un formato que no se pudo usar. Vuelve a intentarlo; no se descontó de tu cupo.");
    const ids = parsed.citations.map((r) => byRef.get(r)?.id).filter((x): x is string => !!x);
    const abstained = parsed.abstain || !parsed.answer.trim() || ids.length === 0;
    return { answer: abstained ? "" : parsed.answer.trim(), citationIds: abstained ? [] : [...new Set(ids)], abstained, model, simulated: false };
  }

  async activity(req: ActivityRequest): Promise<ActivityResult> {
    const byRef = refMap(req.passages);
    const { value: questions, model } = await this.chatParsed(
      activitySystem(req.kind, req.lang, req.maxQuestions),
      passagesBlock(byRef),
      "activity",
      (raw) => {
        const r = normalizeActivity(raw, byRef.size, req.maxQuestions);
        // Forma irreconocible, o propuso preguntas y ninguna se pudo usar: salida inválida (se reintenta).
        // Solo una lista vacía explícita significa «no hay material suficiente».
        if (r.offered === null || (r.offered > 0 && r.questions.length === 0)) throw new Error("actividad inválida");
        return r.questions;
      },
      "La IA devolvió la actividad con un formato que no se pudo usar. Vuelve a intentarlo; no se descontó de tu cupo.",
    );
    return {
      questions: questions.map((q, i) => ({
        id: `q${i + 1}`,
        prompt: q.prompt,
        options: q.options,
        correct: q.correct,
        explanation: q.explanation,
        passageId: byRef.get(q.citation)!.id,
      })),
      model,
      simulated: false,
    };
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const refs = req.items.map((it, i) => ({ ref: `T${i + 1}`, ...it }));
    const user = refs.map((r) => `<t id="${r.ref}">\n${r.text}\n</t>`).join("\n");
    const { value: byRef, model } = await this.chatParsed(
      translateSystem(req.sourceLang, req.targetLang, req.glossary),
      user,
      "translate",
      normalizeTranslation,
      "La traducción llegó con un formato que no se pudo usar.",
    );
    const items = refs
      .filter((r) => checkTranslation(r.text, byRef.get(r.ref), req.glossary).ok)
      .map((r) => ({ id: r.id, text: byRef.get(r.ref)!.trim() }));
    return { items, model, simulated: false };
  }
}
