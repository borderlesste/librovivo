import { z } from "zod";

/** Extrae el primer objeto JSON de una respuesta de modelo (tolera bloques ```json). */
/** Objetos JSON equilibrados del texto (respeta cadenas), en orden de aparición. */
function balancedObjects(text: string): string[] {
  const out: string[] = [];
  for (let start = text.indexOf("{"); start >= 0 && out.length < 20; start = text.indexOf("{", start + 1)) {
    let depth = 0;
    let inStr = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inStr) {
        if (c === "\\") i++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        out.push(text.slice(start, i + 1));
        break;
      }
    }
  }
  return out;
}

function parseLoose(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    // Reparación mínima habitual en modelos pequeños: comas finales y comillas tipográficas como delimitadores.
    return JSON.parse(s.replace(/,\s*([}\]])/g, "$1"));
  }
}

/**
 * Extrae el primer objeto JSON válido de la salida del modelo: tolera bloques ```json```, razonamiento
 * <think>…</think> antes de la respuesta, texto alrededor y comas finales.
 */
export function extractJson(raw: string): unknown {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]!);
  for (const body of [...fenced, text]) {
    for (const candidate of balancedObjects(body)) {
      try {
        const v = parseLoose(candidate);
        if (v && typeof v === "object") return v;
      } catch {
        /* siguiente candidato */
      }
    }
  }
  throw new Error("La salida no contiene JSON");
}

/** «P3», «[P3]», «p 3», «pasaje P3», 3 → «P3». */
export function normRef(v: unknown, prefix = "P"): string | null {
  const first = Array.isArray(v) ? v[0] : v;
  if (typeof first === "number" && Number.isInteger(first)) return `${prefix}${first}`;
  if (typeof first !== "string") return null;
  const m = new RegExp(`${prefix}\\s*-?\\s*(\\d+)`, "i").exec(first) ?? /^\s*\[?\s*(\d+)\s*\]?\s*$/.exec(first);
  return m ? `${prefix}${m[1]}` : null;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const pick = (o: Record<string, unknown>, ...keys: string[]) => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const OPTION_PREFIX = /^\s*(?:\(?[A-Da-d1-4][).:-]|[A-Da-d1-4]\s*[).:-])\s+/;

export interface NormalizedQuestion {
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  citation: string;
}

/**
 * Lee las preguntas de práctica con tolerancia a variaciones de formato frecuentes (claves en español,
 * opciones como objetos o con «A)», respuesta correcta como letra, texto o número desde 1, citas «[P3]»).
 * Las preguntas inválidas se descartan una a una. `offered` = preguntas que el modelo propuso; null si
 * la salida no tiene la forma esperada (se trata como salida inválida, no como «sin material»).
 */
export function normalizeActivity(raw: unknown, refCount: number, max: number): { questions: NormalizedQuestion[]; offered: number | null } {
  const root = raw as Record<string, unknown> | unknown[];
  const list = Array.isArray(root) ? root : pick((root ?? {}) as Record<string, unknown>, "questions", "preguntas", "perguntas", "items");
  if (!Array.isArray(list)) return { questions: [], offered: null };
  const questions: NormalizedQuestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const q = item as Record<string, unknown>;
    const prompt = str(pick(q, "prompt", "question", "pregunta", "pergunta", "enunciado"));
    const rawOpts = pick(q, "options", "opciones", "opcoes", "opções", "choices", "alternativas");
    if (!prompt || prompt.length < 5 || !Array.isArray(rawOpts)) continue;
    const options = rawOpts
      .map((o) => (o && typeof o === "object" ? str(pick(o as Record<string, unknown>, "text", "texto", "label", "option", "opcion")) : str(o)))
      .map((o) => o.replace(OPTION_PREFIX, "").trim())
      .filter(Boolean)
      .map((o) => clip(o, 300));
    if (options.length < 2 || options.length > 4 || new Set(options.map((o) => o.toLowerCase())).size !== options.length) continue;
    const rawCorrect = pick(q, "correct", "correcta", "correta", "answer", "respuesta", "resposta", "correct_answer", "correctIndex", "answerIndex");
    let correct = -1;
    if (typeof rawCorrect === "number" && Number.isInteger(rawCorrect)) {
      correct = rawCorrect >= 0 && rawCorrect < options.length ? rawCorrect : rawCorrect === options.length ? rawCorrect - 1 : -1;
    } else if (typeof rawCorrect === "string") {
      const t = rawCorrect.trim();
      if (/^[A-Da-d]$/.test(t) || /^[A-Da-d][).:]/.test(t)) correct = t.toUpperCase().charCodeAt(0) - 65;
      else if (/^\d+$/.test(t)) {
        const n = Number(t);
        correct = n < options.length ? n : n === options.length ? n - 1 : -1;
      } else {
        const clean = t.replace(OPTION_PREFIX, "").trim().toLowerCase();
        correct = options.findIndex((o) => o.toLowerCase() === clean);
      }
    }
    if (correct < 0 || correct >= options.length) continue;
    const citation = normRef(pick(q, "citation", "cita", "citacao", "citação", "source", "fuente", "passage", "pasaje", "ref"));
    const n = citation ? Number(citation.slice(1)) : 0;
    if (!citation || n < 1 || n > refCount) continue;
    const explanation = clip(str(pick(q, "explanation", "explicacion", "explicación", "explicacao", "explicação", "why")) || "Revisa el pasaje citado.", 600);
    questions.push({ prompt: clip(prompt, 400), options, correct, explanation, citation });
    if (questions.length >= max) break;
  }
  return { questions, offered: list.length };
}

/** Respuesta del chat con tolerancia de formato (claves en español, citas «[P1]» o en una cadena). */
export function normalizeAnswer(raw: unknown): { answer: string; citations: string[]; abstain: boolean } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("respuesta inválida");
  const o = raw as Record<string, unknown>;
  const answer = pick(o, "answer", "respuesta", "resposta");
  if (answer !== undefined && typeof answer !== "string") throw new Error("respuesta inválida");
  const rawCites = pick(o, "citations", "citas", "citacoes", "citações", "sources", "refs");
  const list = Array.isArray(rawCites) ? rawCites : typeof rawCites === "string" ? rawCites.split(/[,;\s]+/) : [];
  const citations = [...new Set(list.map((c) => normRef(c)).filter((c): c is string => !!c))].slice(0, 8);
  const ab = pick(o, "abstain", "abstencion", "abstención", "abster");
  const abstain = ab === true || ab === "true";
  if (answer === undefined && !abstain) throw new Error("respuesta inválida");
  return { answer: clip(String(answer ?? ""), 4000), citations, abstain };
}

/** Traducción por lotes: {"items":[{"id":"T1","text":…}]} con variantes de claves e id («t1», 1). */
export function normalizeTranslation(raw: unknown): Map<string, string> {
  const root = raw as Record<string, unknown> | unknown[];
  const list = Array.isArray(root) ? root : pick((root ?? {}) as Record<string, unknown>, "items", "traducciones", "traducoes", "translations");
  if (!Array.isArray(list)) throw new Error("traducción inválida");
  const out = new Map<string, string>();
  for (const it of list) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const id = normRef(pick(o, "id", "ref"), "T");
    const text = pick(o, "text", "texto", "translation", "traduccion", "traducción");
    if (id && typeof text === "string") out.set(id, text);
  }
  if (out.size === 0 && list.length > 0) throw new Error("traducción inválida");
  return out;
}

export const answerSchema = z.object({
  answer: z.string().max(4000),
  citations: z.array(z.string()).max(8).default([]),
  abstain: z.boolean().default(false),
});

export const activitySchema = z.object({
  questions: z
    .array(
      z.object({
        prompt: z.string().min(5).max(400),
        options: z.array(z.string().min(1).max(300)).min(2).max(4),
        correct: z.number().int().min(0).max(3),
        explanation: z.string().min(1).max(600),
        citation: z.string(),
      }),
    )
    .max(3),
});

export const translateSchema = z.object({
  items: z.array(z.object({ id: z.string(), text: z.string() })),
});

/** Secuencias numéricas (cifras, fechas, porcentajes) normalizadas a dígitos. */
export function numberTokens(text: string): string[] {
  return (text.match(/\d+(?:[.,\s]\d+)*/g) ?? []).map((t) => t.replace(/\D/g, "")).filter(Boolean).sort();
}

export interface ItemCheck {
  ok: boolean;
  reason?: "missing" | "empty" | "numbers" | "glossary" | "length";
}

/** Valida un párrafo traducido: no vacío, cifras conservadas, glosario respetado, longitud razonable. */
export function checkTranslation(source: string, target: string | undefined, glossary: Array<{ source: string; target: string }>): ItemCheck {
  if (target === undefined) return { ok: false, reason: "missing" };
  const t = target.trim();
  if (!t) return { ok: false, reason: "empty" };
  const a = numberTokens(source).join(",");
  const b = numberTokens(t).join(",");
  if (a !== b) return { ok: false, reason: "numbers" };
  const ratio = t.length / Math.max(1, source.length);
  if (source.length > 40 && (ratio < 0.3 || ratio > 3.5)) return { ok: false, reason: "length" };
  const lowS = source.toLocaleLowerCase();
  const lowT = t.toLocaleLowerCase();
  for (const g of glossary) {
    if (g.source && lowS.includes(g.source.toLocaleLowerCase()) && !lowT.includes(g.target.toLocaleLowerCase())) {
      return { ok: false, reason: "glossary" };
    }
  }
  return { ok: true };
}
