import { AppError } from "../errors";
import { recordMetric } from "../metrics";
import { activitySchema, answerSchema, checkTranslation, extractJson, translateSchema } from "./validate";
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

/** URL base fija (sección 8). No se acepta otra desde configuración. */
export const FREEAI_BASE_URL = "https://www.freeai.com/api/v1";

export interface FreeAiOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxConcurrency: number;
  maxRequestsPerMinute: number;
  maxRetries: number;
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

export function assertAllowedModel(model: string | undefined): string {
  if (!model) throw new AppError("ai_unavailable", "FREEAI_TEXT_MODEL es obligatorio: elige un modelo de texto multilingüe explícito.");
  if (model.startsWith("auto")) throw new AppError("ai_unavailable", "No se permite un modelo 'auto' para lectura o traducción: fija un modelo explícito.");
  return model;
}

export class FreeAiText implements TextAI {
  readonly name = "freeai";
  readonly simulated = false;
  private readonly limiter: Limiter;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: FreeAiOptions) {
    assertAllowedModel(opts.model);
    if (!opts.apiKey) throw new AppError("ai_unavailable", "Falta FREEAI_API_KEY en los secretos del servidor.");
    this.limiter = new Limiter(Math.max(1, opts.maxConcurrency), Math.max(1, opts.maxRequestsPerMinute));
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Llama a chat completions. Reintentos acotados respetando Retry-After; nunca cambia de modelo ni de servicio. */
  async chat(system: string, user: string, op: string): Promise<{ content: string; model: string }> {
    let attempt = 0;
    for (;;) {
      await this.limiter.acquire();
      const started = Date.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.opts.timeoutMs);
      let status = 0;
      try {
        const res = await this.fetchImpl(`${FREEAI_BASE_URL}/chat/completions`, {
          method: "POST",
          signal: ctrl.signal,
          headers: { "content-type": "application/json", authorization: `Bearer ${this.opts.apiKey}` },
          body: JSON.stringify({
            model: this.opts.model,
            temperature: 0.2,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          }),
        });
        status = res.status;
        if (res.status === 429 || res.status >= 500) {
          const retryAfter = Number.parseFloat(res.headers.get("retry-after") ?? "");
          if (attempt < this.opts.maxRetries) {
            attempt++;
            const wait = Number.isFinite(retryAfter) ? Math.min(retryAfter * 1000, 20_000) : 500 * 2 ** attempt;
            await this.sleep(wait);
            continue;
          }
          throw new AppError(res.status === 429 ? "rate_limited" : "ai_provider_error", "El proveedor de IA no está disponible ahora.");
        }
        if (!res.ok) throw new AppError("ai_provider_error", `El proveedor de IA respondió ${res.status}.`);
        const json: any = await res.json();
        const observed = String(json?.model ?? "");
        // Si la respuesta no garantiza el modelo autorizado, no se usa.
        if (observed !== this.opts.model) {
          await recordMetric("ai.model_mismatch", 1, { op, provider: "freeai" });
          throw new AppError("ai_provider_error", "La respuesta no proviene del modelo autorizado.");
        }
        const content = json?.choices?.[0]?.message?.content;
        if (typeof content !== "string") throw new AppError("ai_invalid_output", "Respuesta de IA sin contenido.");
        await recordMetric("ai.latency_ms", Date.now() - started, { op, provider: "freeai", model: observed });
        await recordMetric("ai.tokens", Number(json?.usage?.total_tokens ?? 0), { op, provider: "freeai", model: observed });
        return { content, model: observed };
      } catch (err: any) {
        if (err?.name === "AbortError") {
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

  async answer(req: AnswerRequest): Promise<AnswerResult> {
    const byRef = refMap(req.passages);
    const history = req.history
      .slice(-6)
      .map((m) => `${m.role === "user" ? "Lector" : "Asistente"}: ${m.content}`)
      .join("\n");
    const user = [passagesBlock(byRef), history ? `\nConversación previa:\n${history}` : "", `\nPregunta del lector:\n${req.question}`].join("\n");
    const { content, model } = await this.chat(answerSystem(req.lang, req.mode), user, "answer");
    let parsed;
    try {
      parsed = answerSchema.parse(extractJson(content));
    } catch {
      throw new AppError("ai_invalid_output", "La respuesta de IA no tuvo un formato válido.");
    }
    const ids = parsed.citations.map((r) => byRef.get(r)?.id).filter((x): x is string => !!x);
    const abstained = parsed.abstain || !parsed.answer.trim() || ids.length === 0;
    return { answer: abstained ? "" : parsed.answer.trim(), citationIds: abstained ? [] : [...new Set(ids)], abstained, model, simulated: false };
  }

  async activity(req: ActivityRequest): Promise<ActivityResult> {
    const byRef = refMap(req.passages);
    const { content, model } = await this.chat(activitySystem(req.kind, req.lang, req.maxQuestions), passagesBlock(byRef), "activity");
    let parsed;
    try {
      parsed = activitySchema.parse(extractJson(content));
    } catch {
      throw new AppError("ai_invalid_output", "La actividad generada no tuvo un formato válido.");
    }
    const questions = parsed.questions
      .filter((q) => q.correct < q.options.length && byRef.has(q.citation))
      .slice(0, req.maxQuestions)
      .map((q, i) => ({
        id: `q${i + 1}`,
        prompt: q.prompt,
        options: q.options,
        correct: q.correct,
        explanation: q.explanation,
        passageId: byRef.get(q.citation)!.id,
      }));
    return { questions, model, simulated: false };
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const refs = req.items.map((it, i) => ({ ref: `T${i + 1}`, ...it }));
    const user = refs.map((r) => `<t id="${r.ref}">\n${r.text}\n</t>`).join("\n");
    const { content, model } = await this.chat(translateSystem(req.sourceLang, req.targetLang, req.glossary), user, "translate");
    let parsed;
    try {
      parsed = translateSchema.parse(extractJson(content));
    } catch {
      throw new AppError("ai_invalid_output", "La traducción no tuvo un formato válido.");
    }
    const byRef = new Map(parsed.items.map((i) => [i.id, i.text]));
    const items = refs
      .filter((r) => checkTranslation(r.text, byRef.get(r.ref), req.glossary).ok)
      .map((r) => ({ id: r.id, text: byRef.get(r.ref)!.trim() }));
    return { items, model, simulated: false };
  }
}
