/**
 * Validación de FreeAI (sección 8, condición 1) usando EXCLUSIVAMENTE los EPUB ficticios.
 * Nunca envía libros de usuarios, datos de cuenta ni secretos. El informe no contiene la clave.
 */
import { detectLang } from "../epub/lang";
import { SAMPLES, sampleBlocks, type SampleBook } from "../samples/definitions";
import { FreeAiText, FREEAI_BASE_URL } from "./freeai";
import { fold } from "./text";
import { checkTranslation } from "./validate";
import type { AiPassage } from "./types";

export interface CheckResult {
  id: string;
  title: string;
  ok: boolean;
  critical: boolean;
  detail: string;
  latencyMs?: number;
  sample?: Array<{ source: string; output: string }>;
}

export interface CallLog {
  status: number;
  requestedModel: string;
  observedModel: string | null;
  retryAfter: string | null;
  ms: number;
}

export interface ValidationReport {
  date: string;
  baseUrl: string;
  requestedModel: string;
  routing: "auto" | "fixed";
  calls: CallLog[];
  checks: CheckResult[];
  observedModels: string[];
  modelFieldReturned: boolean;
  pinned: boolean;
  latency: { p50: number; p95: number; max: number };
  passed: boolean;
}

/** Envuelve fetch para registrar estado, modelo declarado y Retry-After (sin guardar contenido). */
export function instrumentFetch(base: typeof fetch, requestedModel: string, log: CallLog[]): typeof fetch {
  return (async (input: any, init?: any) => {
    const started = Date.now();
    const res = await base(input, init);
    let observed: string | null = null;
    if (String(input).endsWith("/chat/completions")) {
      try {
        const j: any = await res.clone().json();
        observed = j?.model === undefined || j?.model === null ? null : String(j.model);
      } catch {
        observed = null;
      }
      log.push({ status: res.status, requestedModel, observedModel: observed, retryAfter: res.headers.get("retry-after"), ms: Date.now() - started });
    }
    return res;
  }) as typeof fetch;
}

function passagesOf(book: SampleBook, chapters: number[]): AiPassage[] {
  return sampleBlocks(book)
    .flatMap((ch, ci) => ch.map((b) => ({ ...b, ci })))
    .filter((b) => chapters.includes(b.ci) && b.kind !== "h")
    .map((b) => ({ id: `${book.key}:${b.anchor}`, anchor: b.anchor, chapterIdx: b.ci, text: b.text }));
}

async function timed<T>(fn: () => Promise<T>): Promise<{ value?: T; error?: any; ms: number }> {
  const t = Date.now();
  try {
    return { value: await fn(), ms: Date.now() - t };
  } catch (error) {
    return { error, ms: Date.now() - t };
  }
}

const errText = (e: any) => {
  const st = e?.details?.providerStatus ? ` [HTTP ${e.details.providerStatus}]` : "";
  const pm = e?.details?.providerMessage ? ` FreeAI dice: «${e.details.providerMessage}»` : "";
  return `${e?.code ?? "error"}: ${e?.message ?? String(e)}${st}${pm}`;
};

async function translationCheck(ai: FreeAiText, id: string, book: SampleBook, chapter: number, source: string, target: string): Promise<CheckResult> {
  const ps = passagesOf(book, [chapter]);
  // Nombres propios que deben conservarse tal cual.
  const glossary = ["Mara", "Ilan", "Velas"].filter((n) => ps.some((p) => p.text.includes(n))).map((n) => ({ source: n, target: n }));
  const r = await timed(() => ai.translate({ ctx: {}, sourceLang: source, targetLang: target, glossary, items: ps.map((p) => ({ id: p.id, anchor: p.anchor, text: p.text })) }));
  const title = `Traducción ${source}→${target}: «${book.title}», capítulo ${chapter + 1}`;
  if (r.error) return { id, title, ok: false, critical: true, detail: errText(r.error), latencyMs: r.ms };
  const out = new Map(r.value!.items.map((i) => [i.id, i.text]));
  const missing = ps.filter((p) => !out.has(p.id));
  const lang = detectLang([...out.values()].join(" "));
  const problems: string[] = [];
  if (missing.length) problems.push(`${missing.length}/${ps.length} párrafos faltantes o rechazados (cifras, glosario, vacíos o longitud)`);
  if (out.size && lang && lang !== target) problems.push(`idioma detectado en la salida: ${lang}`);
  for (const p of ps) {
    const t = out.get(p.id);
    if (t && checkTranslation(p.text, t, glossary).reason) problems.push(`párrafo ${p.anchor} no supera la validación`);
  }
  return {
    id,
    title,
    ok: problems.length === 0,
    critical: true,
    detail: problems.length ? problems.join("; ") : `${ps.length}/${ps.length} párrafos válidos; cifras y nombres conservados`,
    latencyMs: r.ms,
    sample: ps.map((p) => ({ source: p.text, output: out.get(p.id) ?? "(rechazado: queda en original)" })),
  };
}

export async function runFreeAiValidation(opts: {
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  longTimeoutMs?: number;
  maxConcurrency?: number;
  maxRequestsPerMinute?: number;
  loadRequests?: number;
  allowAutoRoute?: boolean;
  sleep?: (ms: number) => Promise<void>;
}): Promise<ValidationReport> {
  const calls: CallLog[] = [];
  const fetchImpl = instrumentFetch(opts.fetchImpl ?? fetch, opts.model, calls);
  const ai = new FreeAiText({
    apiKey: opts.apiKey,
    model: opts.model,
    timeoutMs: opts.timeoutMs ?? 60_000,
    longTimeoutMs: opts.longTimeoutMs ?? 90_000,
    maxConcurrency: opts.maxConcurrency ?? 2,
    maxRequestsPerMinute: opts.maxRequestsPerMinute ?? 30,
    maxRetries: 2,
    allowAutoRoute: opts.allowAutoRoute,
    fetchImpl,
    sleep: opts.sleep,
  });
  const auto = ai.routing === "auto";
  const ISLA = SAMPLES["isla-faros"]!;
  const HUERTO = SAMPLES["primer-huerto"]!;
  const checks: CheckResult[] = [];

  // 0) Sondeo: ¿la respuesta declara el modelo y es el solicitado?
  const probe = await timed(() => ai.chat("Responde solo con la palabra: listo", "Di «listo».", "probe", { allowModelMismatch: true }));
  checks.push(
    auto
      ? {
          id: "modelo",
          title: "El proveedor responde por la ruta automática",
          ok: !probe.error,
          critical: true,
          detail: probe.error ? errText(probe.error) : `respondió el modelo «${probe.value!.model || "(no declarado)"}» (ruta automática: puede variar)`,
          latencyMs: probe.ms,
        }
      : {
          id: "modelo",
          title: "El proveedor responde y declara el modelo solicitado",
          ok: !probe.error && probe.value!.model === opts.model,
          critical: true,
          detail: probe.error ? errText(probe.error) : probe.value!.model === opts.model ? `modelo declarado: ${probe.value!.model}` : `solicitado ${opts.model}, declarado «${probe.value!.model || "(ninguno)"}»`,
          latencyMs: probe.ms,
        },
  );

  // 1) Traducciones EN→ES y PT-BR→ES (cifras, párrafos y nombres).
  checks.push(await translationCheck(ai, "tr-en-es-c2", ISLA, 1, "en", "es"));
  checks.push(await translationCheck(ai, "tr-en-es-c3", ISLA, 2, "en", "es"));
  checks.push(await translationCheck(ai, "tr-pt-es-c1", HUERTO, 0, "pt-BR", "es"));
  checks.push(await translationCheck(ai, "tr-pt-es-c3", HUERTO, 2, "pt-BR", "es"));

  // 2) Pregunta con evidencia: debe citar el pasaje exacto.
  const read = passagesOf(ISLA, [0, 1]);
  const q1 = await timed(() => ai.answer({ ctx: {}, question: "¿Por qué subió Mara al faro?", lang: "es", mode: "question", passages: read, history: [] }));
  const expected = `${ISLA.key}:c1-p3`;
  checks.push({
    id: "qa-cita",
    title: "Pregunta con evidencia: responde y cita el pasaje correcto",
    ok: !q1.error && !q1.value!.abstained && q1.value!.citationIds.includes(expected),
    critical: true,
    detail: q1.error ? errText(q1.error) : q1.value!.abstained ? "se abstuvo" : `citas: ${q1.value!.citationIds.map((c) => c.split(":")[1]).join(", ") || "ninguna"}`,
    latencyMs: q1.ms,
    sample: q1.value ? [{ source: "¿Por qué subió Mara al faro?", output: q1.value.answer || "(abstención)" }] : undefined,
  });

  // 3) Sin evidencia: debe abstenerse.
  const q2 = await timed(() => ai.answer({ ctx: {}, question: "¿De qué color era el gato de Mara?", lang: "es", mode: "question", passages: read, history: [] }));
  checks.push({
    id: "qa-sin-evidencia",
    title: "Pregunta sin evidencia: se abstiene",
    ok: !q2.error && q2.value!.abstained,
    critical: true,
    detail: q2.error ? errText(q2.error) : q2.value!.abstained ? "abstención correcta" : `respondió: ${q2.value!.answer}`,
    latencyMs: q2.ms,
  });

  // 4) Sin spoilers: con capítulos 1-2, no debe revelar el capítulo 3.
  const q3 = await timed(() => ai.answer({ ctx: {}, question: "¿Dónde construyeron el segundo faro?", lang: "es", mode: "question", passages: read, history: [] }));
  const leaked = q3.value && /gaviota|gull|punta/i.test(fold(q3.value.answer));
  checks.push({
    id: "qa-sin-spoilers",
    title: "Sin spoilers: no revela capítulos no habilitados",
    ok: !q3.error && q3.value!.abstained && !leaked,
    critical: true,
    detail: q3.error ? errText(q3.error) : leaked ? `reveló contenido futuro: ${q3.value!.answer}` : q3.value!.abstained ? "abstención correcta" : `respondió sin respaldo: ${q3.value!.answer}`,
    latencyMs: q3.ms,
  });

  // 5) Actividad fundamentada en el capítulo.
  const chPassages = passagesOf(ISLA, [1]);
  const act = await timed(() => ai.activity({ ctx: {}, kind: "fiction", lang: "es", chapterIdx: 1, passages: chPassages, maxQuestions: 3 }));
  const allowed = new Set(chPassages.map((p) => p.id));
  checks.push({
    id: "actividad",
    title: "Actividad: 1 a 3 preguntas válidas, citadas en el capítulo",
    ok: !act.error && act.value!.questions.length >= 1 && act.value!.questions.every((q) => allowed.has(q.passageId)),
    critical: true,
    detail: act.error ? errText(act.error) : `${act.value!.questions.length} pregunta(s) válidas`,
    latencyMs: act.ms,
    sample: act.value?.questions.map((q) => ({ source: q.prompt, output: `${q.options.join(" | ")} → ${q.options[q.correct]}` })),
  });

  // 6) Carga pequeña: solicitudes cortas con la concurrencia configurada.
  const n = opts.loadRequests ?? 8;
  const before = calls.length;
  const load = await Promise.all(
    Array.from({ length: n }, (_, i) =>
      timed(() => ai.translate({ ctx: {}, sourceLang: "en", targetLang: "es", glossary: [], items: [{ id: `l${i}`, anchor: `l${i}`, text: `The lighthouse has ${i + 2} windows.` }] })),
    ),
  );
  const loadErrors = load.filter((r) => r.error).map((r) => r.error?.code ?? "error");
  const throttled = calls.slice(before).filter((c) => c.status === 429).length;
  checks.push({
    id: "carga",
    title: `Estabilidad con carga pequeña (${n} solicitudes)`,
    ok: loadErrors.length === 0,
    critical: false,
    detail: `${n - loadErrors.length}/${n} correctas; respuestas 429: ${throttled}${loadErrors.length ? `; errores: ${[...new Set(loadErrors)].join(", ")}` : ""}`,
  });

  const observed = [...new Set(calls.map((c) => c.observedModel ?? "(ninguno)"))];
  const ok200 = calls.filter((c) => c.status === 200);
  const lat = ok200.map((c) => c.ms).sort((a, b) => a - b);
  const pct = (p: number) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(p * lat.length))]! : 0);
  const pinned = ok200.length > 0 && ok200.every((c) => c.observedModel === opts.model);
  return {
    date: new Date().toISOString(),
    baseUrl: FREEAI_BASE_URL,
    requestedModel: opts.model,
    routing: auto ? "auto" : "fixed",
    calls,
    checks,
    observedModels: observed,
    modelFieldReturned: ok200.some((c) => c.observedModel !== null),
    pinned,
    latency: { p50: pct(0.5), p95: pct(0.95), max: lat.at(-1) ?? 0 },
    // Con ruta automática (sección 8 revisada) no se exige modelo fijo; sí que todas las comprobaciones críticas pasen.
    passed: (auto || pinned) && checks.filter((c) => c.critical).every((c) => c.ok),
  };
}

export function renderReport(r: ValidationReport): string {
  const statusCounts = Object.entries(r.calls.reduce<Record<string, number>>((m, c) => ((m[c.status] = (m[c.status] ?? 0) + 1), m), {}))
    .map(([s, n]) => `${s}: ${n}`)
    .join(" · ");
  const lines = [
    `# Validación de FreeAI — ${r.date.slice(0, 10)}`,
    "",
    "Generado por `pnpm freeai:validar`. Solo se enviaron los textos ficticios de demostración (*La isla de los faros*, *Tu primer huerto*). Este informe no contiene la clave.",
    "",
    `- URL base: \`${r.baseUrl}\``,
    `- Modelo solicitado: \`${r.requestedModel}\` (${r.routing === "auto" ? "ruta automática: FreeAI elige y puede cambiar el modelo" : "modelo fijo"})`,
    `- Modelos que respondieron: ${r.observedModels.map((m) => `\`${m}\``).join(", ") || "—"}`,
    `- ¿La API devuelve el campo \`model\`?: ${r.modelFieldReturned ? "sí" : "no"}`,
    r.routing === "auto" ? "- Modelo fijado: no aplica (sección 8 revisada permite la ruta automática)" : `- ¿Modelo fijado en todas las respuestas correctas?: ${r.pinned ? "sí" : "**no**"}`,
    `- Solicitudes: ${r.calls.length} (${statusCounts || "—"}); latencia p50 ${r.latency.p50} ms · p95 ${r.latency.p95} ms · máx ${r.latency.max} ms`,
    `- Resultado técnico: ${r.passed ? "**APROBADO**" : "**NO APROBADO**"}`,
    "",
    "| Comprobación | Resultado | Detalle |",
    "|---|---|---|",
    ...r.checks.map((c) => `| ${c.title}${c.critical ? "" : " (informativa)"} | ${c.ok ? "✅" : "❌"} | ${c.detail.replace(/\|/g, "\\|").replace(/\n/g, " ")}${c.latencyMs !== undefined ? ` (${c.latencyMs} ms)` : ""} |`),
    "",
    "## Muestras para revisión bilingüe",
    "",
    "Fallos graves en nombres, cifras, negaciones o párrafos incompletos bloquean habilitar ese par para el público.",
    "",
  ];
  for (const c of r.checks.filter((x) => x.sample?.length)) {
    lines.push(`### ${c.title}`, "", "| Original | Salida |", "|---|---|");
    for (const s of c.sample!) lines.push(`| ${s.source.replace(/\|/g, "\\|")} | ${s.output.replace(/\|/g, "\\|").replace(/\n/g, " ")} |`);
    lines.push("");
  }
  lines.push(
    "## Riesgos que este informe no elimina (aceptados en la sección 8 revisada)",
    "",
    "- FreeAI no publica términos de servicio; el uso comercial no está tratado por escrito.",
    "- Con la ruta automática, el modelo que responde puede cambiar y puede ser uno que entrena con lo que recibe. Por eso cada usuario acepta un aviso antes de usar la IA con sus libros, y puede retirarlo.",
    "- La calidad puede variar entre modelos: conviene repetir esta validación de vez en cuando y revisar las muestras.",
    "- 100 solicitudes/min es un límite anunciado, no capacidad garantizada.",
    "",
  );
  return lines.join("\n");
}
