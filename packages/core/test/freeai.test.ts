import { describe, expect, it } from "vitest";
import { FreeAiText, isAutoRoute, assertAllowedModel } from "../src/ai/freeai";
import { renderReport, runFreeAiValidation } from "../src/ai/freeai-validation";
import { realBooksBlockers, resolveTextAi } from "../src/ai";
import { loadConfig } from "../src/config";
import { SAMPLES, sampleBlocks } from "../src/samples/definitions";
import { metrics } from "./helpers";

const MODEL = "proveedor/modelo-multilingue:free";

/** Servidor compatible con OpenAI simulado en memoria, con material ficticio. */
function fakeFreeAi(opts: { model?: (n: number) => string | undefined; failFirst?: number } = {}) {
  const fixtures = new Map<string, string>();
  for (const b of Object.values(SAMPLES)) for (const ch of sampleBlocks(b)) for (const x of ch) if (x.es) fixtures.set(x.text, x.es);
  let n = 0;
  const reply = (content: string) => {
    const model = opts.model ? opts.model(n) : MODEL;
    return new Response(JSON.stringify({ ...(model === undefined ? {} : { model }), choices: [{ message: { content } }], usage: { total_tokens: 42 } }), { status: 200 });
  };
  return (async (url: string, init: any) => {
    n++;
    if (String(url).endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: MODEL }, { id: "auto/coding:free" }] }), { status: 200 });
    if (opts.failFirst && n <= opts.failFirst) return new Response("ocupado", { status: 429, headers: { "retry-after": "1" } });
    const body = JSON.parse(init.body);
    const system: string = body.messages[0].content;
    const user: string = body.messages[1].content;
    if (system.startsWith("Responde solo")) return reply("listo");
    if (system.includes("Traduce")) {
      const items = [...user.matchAll(/<t id="(T\d+)">\n([\s\S]*?)\n<\/t>/g)].map(([, id, text]) => ({
        id,
        text: fixtures.get(text!) ?? text!.replace(/The lighthouse has (\d+) windows\./, "El faro tiene $1 ventanas."),
      }));
      return reply(JSON.stringify({ items }));
    }
    if (system.includes("asistente de lectura")) {
      const ps = [...user.matchAll(/<pasaje id="(P\d+)"[^>]*>\n([\s\S]*?)\n<\/pasaje>/g)];
      const q = user.split("Pregunta del lector:\n")[1] ?? "";
      const hit = /subió/.test(q) ? ps.find(([, , t]) => /climbed the lighthouse/.test(t!)) : undefined;
      return reply(JSON.stringify(hit ? { answer: fixtures.get(hit[2]!), citations: [hit[1]], abstain: false } : { answer: "", citations: [], abstain: true }));
    }
    if (system.includes("preguntas de práctica")) {
      return reply(JSON.stringify({ questions: [{ prompt: "¿Qué rompió la tormenta?", options: ["La ventana", "El puerto", "El barco"], correct: 0, explanation: "La tormenta rompió la ventana.", citation: "P1" }] }));
    }
    return reply("{}");
  }) as unknown as typeof fetch;
}

describe("FreeAI: políticas publicadas aplicadas en el código", () => {
  it("detecta las rutas automáticas; solo se admiten con FREEAI_ALLOW_AUTO_ROUTE", () => {
    for (const m of ["auto/coding:free", "auto:free", "auto", "kilo-auto/free", "openrouter/free", "openrouter/auto", "AUTO/fast", ""]) expect(isAutoRoute(m)).toBe(true);
    for (const m of ["qwen/qwen3-vl-plus:free", "deepseek/deepseek-v3.2", "Qwen/Qwen3.5-397B-A17B", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "mistral"]) expect(isAutoRoute(m)).toBe(false);
    expect(() => assertAllowedModel("auto/coding:free")).toThrow(/FREEAI_ALLOW_AUTO_ROUTE/);
    expect(assertAllowedModel("auto/coding:free", { allowAutoRoute: true })).toBe("auto/coding:free");
  });

  it("ruta automática: acepta el modelo que FreeAI elija y lo registra", async () => {
    const ai = new FreeAiText({
      apiKey: "fai_clave_de_prueba_123",
      model: "auto/coding:free",
      allowAutoRoute: true,
      timeoutMs: 1000,
      maxConcurrency: 1,
      maxRequestsPerMinute: 10,
      maxRetries: 0,
      fetchImpl: (async () => new Response(JSON.stringify({ model: "qwen/qwen3-coder:free", choices: [{ message: { content: "listo" } }] }), { status: 200 })) as any,
    });
    expect(ai.routing).toBe("auto");
    expect(await ai.chat("s", "u", "t")).toEqual({ content: "listo", model: "qwen/qwen3-coder:free" });
    expect(metrics.some((m) => m.name === "ai.auto_route_model" && m.tags.model === "qwen/qwen3-coder:free")).toBe(true);
  });

  it("el tope por minuto nunca supera el límite anunciado de 100 por cuenta", async () => {
    let calls = 0;
    const ai = new FreeAiText({
      apiKey: "fai_clave_de_prueba_123",
      model: MODEL,
      timeoutMs: 1000,
      maxConcurrency: 5,
      maxRequestsPerMinute: 500,
      maxRetries: 0,
      fetchImpl: (async () => {
        calls++;
        return new Response(JSON.stringify({ model: MODEL, choices: [{ message: { content: "ok" } }] }), { status: 200 });
      }) as any,
    });
    const results = await Promise.allSettled(Array.from({ length: 105 }, () => ai.chat("s", "u", "t")));
    expect(calls).toBe(99);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(6);
  });

  it("errores HTTP con mensajes claros y sin cambiar de modelo", async () => {
    const mk = (status: number) =>
      new FreeAiText({ apiKey: "fai_clave_de_prueba_123", model: MODEL, timeoutMs: 1000, maxConcurrency: 1, maxRequestsPerMinute: 10, maxRetries: 0, fetchImpl: (async () => new Response("", { status })) as any });
    await expect(mk(401).chat("s", "u", "t")).rejects.toThrow(/token/);
    await expect(mk(404).chat("s", "u", "t")).rejects.toThrow(/no está disponible en FreeAI/);
    await expect(mk(400).chat("s", "u", "t")).rejects.toThrow(/FREEAI_TEXT_MODEL/);
    // Respuesta sin campo model: no se puede garantizar el modelo → se descarta.
    const noModel = new FreeAiText({
      apiKey: "fai_clave_de_prueba_123",
      model: MODEL,
      timeoutMs: 1000,
      maxConcurrency: 1,
      maxRequestsPerMinute: 10,
      maxRetries: 0,
      fetchImpl: (async () => new Response(JSON.stringify({ choices: [{ message: { content: "x" } }] }), { status: 200 })) as any,
    });
    await expect(noModel.chat("s", "u", "t")).rejects.toThrow(/modelo autorizado/);
    expect(metrics.some((m) => m.name === "ai.model_mismatch" && m.tags.model === "(ninguno)")).toBe(true);
  });

  it("muestra el motivo de FreeAI en un 400, saneado y sin el token", async () => {
    const ai = new FreeAiText({
      apiKey: "fai_clave_de_prueba_123",
      model: MODEL,
      timeoutMs: 1000,
      maxConcurrency: 1,
      maxRequestsPerMinute: 10,
      maxRetries: 0,
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: { message: "Model 'x' not found for key fai_SECRETO_abc. Use provider/model.\n<b>hint</b>" } }), { status: 400 })) as any,
    });
    const err: any = await ai.chat("s", "u", "t").catch((e) => e);
    expect(err.details).toEqual({ providerStatus: 400, providerMessage: "Model 'x' not found for key fai_*** Use provider/model. hint" });
    expect(JSON.stringify(err)).not.toContain("SECRETO");
  });

  it("libros reales (sección 8 revisada): interruptor + proveedor + consentimiento de la cuenta", () => {
    const base = { AI_TEXT_PROVIDER: "freeai", FREEAI_API_KEY: "fai_clave_de_prueba_123", FREEAI_TEXT_MODEL: "auto/coding:free", FREEAI_ALLOW_AUTO_ROUTE: "true" };
    const off = loadConfig({ ...base });
    expect(realBooksBlockers(off)).toEqual(["AI_REAL_BOOKS_ENABLED está desactivado"]);
    expect(resolveTextAi({ is_sample: false }, off, { consented: true }).ok).toBe(false);
    const on = loadConfig({ ...base, AI_REAL_BOOKS_ENABLED: "true" });
    expect(realBooksBlockers(on)).toEqual([]);
    const noConsent = resolveTextAi({ is_sample: false }, on, { consented: false });
    expect(!noConsent.ok && noConsent.reason).toBe("needs_consent");
    const ok = resolveTextAi({ is_sample: false }, on, { consented: true });
    expect(ok.ok && ok.ai.name).toBe("freeai");
    expect(ok.ok && (ok.ai as FreeAiText).routing).toBe("auto");
    // Los libros de muestra no requieren consentimiento.
    expect(resolveTextAi({ is_sample: true }, on).ok).toBe(true);
    // Ruta automática sin permiso explícito: mal configurado, sin respaldo en otro proveedor.
    const r3 = resolveTextAi({ is_sample: true }, loadConfig({ ...base, FREEAI_ALLOW_AUTO_ROUTE: "false" }));
    expect(!r3.ok && r3.reason).toBe("misconfigured");
  });
});

describe("pnpm freeai:validar (con servidor simulado)", () => {
  it("modelo fijo y salidas correctas → APROBADO, informe sin la clave", async () => {
    const key = "fai_SECRETO_que_no_debe_aparecer";
    const r = await runFreeAiValidation({ apiKey: key, model: MODEL, fetchImpl: fakeFreeAi(), sleep: async () => {} });
    for (const c of r.checks) expect(c, c.title).toMatchObject({ ok: true });
    expect(r.pinned).toBe(true);
    expect(r.passed).toBe(true);
    const md = renderReport(r);
    expect(md).toContain("APROBADO");
    expect(md).toContain("Les llevó 14 meses y 3.200 piedras transportadas en barco.");
    expect(md).not.toContain(key);
  });

  it("si FreeAI cambia de modelo o no lo declara → NO APROBADO", async () => {
    const r = await runFreeAiValidation({ apiKey: "fai_clave_de_prueba_123", model: MODEL, fetchImpl: fakeFreeAi({ model: (n) => (n % 2 ? MODEL : "otro/modelo") }), sleep: async () => {} });
    expect(r.pinned).toBe(false);
    expect(r.passed).toBe(false);
    expect(r.observedModels).toContain("otro/modelo");
    const r2 = await runFreeAiValidation({ apiKey: "fai_clave_de_prueba_123", model: MODEL, fetchImpl: fakeFreeAi({ model: () => undefined }), sleep: async () => {} });
    expect(r2.modelFieldReturned).toBe(false);
    expect(r2.passed).toBe(false);
  });

  it("saturación inicial: respeta Retry-After y lo registra", async () => {
    const waits: number[] = [];
    const r = await runFreeAiValidation({ apiKey: "fai_clave_de_prueba_123", model: MODEL, fetchImpl: fakeFreeAi({ failFirst: 1 }), sleep: async (ms) => void waits.push(ms) });
    expect(waits).toEqual([1000]);
    expect(r.calls[0]!.status).toBe(429);
    expect(r.passed).toBe(true);
  });

  it("ruta automática: aprueba aunque el modelo varíe y lista los que respondieron", async () => {
    const r = await runFreeAiValidation({
      apiKey: "fai_clave_de_prueba_123",
      model: "auto/coding:free",
      allowAutoRoute: true,
      fetchImpl: fakeFreeAi({ model: (n) => (n % 2 ? "deepseek/deepseek-v3.2" : "qwen/qwen3-coder:free") }),
      sleep: async () => {},
    });
    expect(r.routing).toBe("auto");
    expect(r.passed).toBe(true);
    expect(r.observedModels.sort()).toEqual(["deepseek/deepseek-v3.2", "qwen/qwen3-coder:free"]);
    expect(renderReport(r)).toContain("ruta automática");
  });

  it("listado de modelos si la API lo ofrece", async () => {
    const ai = new FreeAiText({ apiKey: "fai_clave_de_prueba_123", model: MODEL, timeoutMs: 1000, maxConcurrency: 1, maxRequestsPerMinute: 10, maxRetries: 0, fetchImpl: fakeFreeAi() });
    expect(await ai.listModels()).toEqual({ available: true, ids: [MODEL, "auto/coding:free"], status: 200 });
  });
});
