import { getDb } from "./db";

/**
 * Métricas agregadas sin contenido privado. Las etiquetas solo admiten códigos cortos
 * (operación, proveedor, modelo, código de error); nunca títulos, textos, preguntas ni audio.
 */
type Tags = Record<string, string | number | boolean | undefined>;

const ALLOWED_TAGS = new Set(["op", "provider", "model", "code", "status", "resource", "state", "placement", "lang", "pair", "simulated"]);

export type MetricSink = (name: string, value: number, tags: Record<string, string | number | boolean>) => Promise<void>;

let sink: MetricSink = async (name, value, tags) => {
  await getDb().query("insert into metrics(name, value, tags) values ($1, $2, $3)", [name, value, JSON.stringify(tags)]);
};

export function setMetricSink(s: MetricSink) {
  sink = s;
}

export async function recordMetric(name: string, value = 1, tags: Tags = {}): Promise<void> {
  const clean: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(tags)) {
    if (!ALLOWED_TAGS.has(k) || v === undefined) continue;
    clean[k] = typeof v === "string" ? v.slice(0, 64) : v;
  }
  try {
    await sink(name, Number.isFinite(value) ? value : 0, clean);
  } catch {
    // La telemetría nunca debe romper una operación del lector.
  }
}
