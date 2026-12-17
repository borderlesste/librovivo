import { z } from "zod";

/** Extrae el primer objeto JSON de una respuesta de modelo (tolera bloques ```json). */
export function extractJson(raw: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const body = fenced ? fenced[1]! : raw;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("La salida no contiene JSON");
  return JSON.parse(body.slice(start, end + 1));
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
