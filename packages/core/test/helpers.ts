import { randomUUID } from "node:crypto";
import { afterAll } from "vitest";
import type { TextAI, AnswerRequest, ActivityRequest, TranslateRequest } from "../src/ai/types";
import { contentTokens } from "../src/ai/text";
import { getConfig } from "../src/config";
import { getDb } from "../src/db";
import { drainJobs } from "../src/jobs/run";
import { setMetricSink } from "../src/metrics";
import { register } from "../src/services/auth";
import { startImport } from "../src/services/books";
import type { Ctx } from "../src/services/context";
import { MemoryStorage } from "../src/storage";
import { buildEpub, coverPng } from "../src/samples/build";

export const metrics: Array<{ name: string; value: number; tags: Record<string, unknown> }> = [];
setMetricSink(async (name, value, tags) => {
  metrics.push({ name, value, tags });
});

export function makeCtx(): Ctx & { storage: MemoryStorage } {
  return { db: getDb(), storage: new MemoryStorage() };
}

afterAll(async () => {
  // El pool global se comparte entre pruebas del mismo archivo.
});

export async function newAccount(ctx: Ctx, opts: { adult?: boolean; noAiConsent?: boolean } = {}) {
  const acc = await register(ctx.db, `lector-${randomUUID()}@prueba.test`, "contraseña-segura");
  if (opts.adult) await ctx.db.query("update accounts set audience = 'adult' where id = $1", [acc.id]);
  // Por defecto las cuentas de prueba ya aceptaron el aviso de IA (sección 8 revisada).
  if (!opts.noAiConsent) {
    await ctx.db.query("update accounts set ai_consent_at = now(), ai_consent_version = $2, ai_consent_age_confirmed = true where id = $1", [acc.id, getConfig().AI_CONSENT_VERSION]);
  }
  return acc;
}

export const key = () => randomUUID().replace(/-/g, "");

export function fictionEpub(title = "El reloj de arena", opts: { cover?: boolean; toc?: "nav" | "ncx" | "none"; subjects?: string[]; author?: string | null; lang?: string } = {}) {
  return buildEpub({
    title,
    author: opts.author === null ? undefined : (opts.author ?? "Autora de prueba"),
    language: opts.lang ?? "es",
    subjects: opts.subjects ?? [],
    toc: opts.toc ?? "nav",
    cover: opts.cover === false ? undefined : coverPng([20, 40, 60], [200, 160, 40], 40, 60),
    identifier: `urn:test:${title}`,
    chapters: [
      {
        title: "Capítulo uno: El reloj",
        blocks: [
          { kind: "h", text: "Capítulo uno: El reloj" },
          { kind: "p", text: "Lucía encontró un reloj de arena en el desván de su abuela." },
          { kind: "p", text: "El reloj tenía grabada la fecha 1887 y una inicial: R." },
          { kind: "p", text: "Cada vez que lo giraba, la casa olía a mar." },
        ],
      },
      {
        title: "Capítulo dos: El viaje",
        blocks: [
          { kind: "h", text: "Capítulo dos: El viaje" },
          { kind: "p", text: "Lucía viajó en tren hasta el puerto de Almar para buscar a la familia R." },
          { kind: "p", text: "En el puerto conoció a Bruno, un relojero jubilado." },
        ],
      },
      {
        title: "Capítulo tres: El secreto",
        blocks: [
          { kind: "h", text: "Capítulo tres: El secreto" },
          { kind: "p", text: "Bruno reveló que la R era de Rosalía, la bisabuela de Lucía, capitana de un velero." },
          { kind: "p", text: "Rosalía había cruzado el océano 7 veces con el reloj a bordo." },
        ],
      },
    ],
  });
}

export function manualEpub(title = "Redes caseras") {
  return buildEpub({
    title,
    author: "Técnico de prueba",
    language: "es",
    subjects: ["Tecnología"],
    toc: "ncx",
    identifier: `urn:test:${title}`,
    chapters: [
      {
        title: "Instalar el router",
        blocks: [
          { kind: "h", text: "Instalar el router" },
          { kind: "p", text: "Conecta el router al módem con el cable de red amarillo." },
          { kind: "p", text: "Enciende el router y espera 2 minutos hasta que la luz quede fija." },
        ],
      },
      {
        title: "Configurar el wifi",
        blocks: [
          { kind: "h", text: "Configurar el wifi" },
          { kind: "p", text: "Abre la dirección 192.168.1.1 en el navegador e inicia sesión." },
          { kind: "p", text: "Elige una contraseña wifi de al menos 12 caracteres." },
        ],
      },
    ],
  });
}

export async function importBook(ctx: Ctx, accountId: string, bytes: Uint8Array, categoryId: string | null = null) {
  const book = await startImport(ctx, accountId, { bytes, rightsConfirmed: true, uploadKey: key(), categoryId });
  await drainJobs(ctx, { force: true });
  return book;
}

export async function systemCategory(ctx: Ctx, systemKey: string): Promise<string> {
  const r = await ctx.db.query<{ id: string }>("select id from categories where system_key = $1", [systemKey]);
  return r.rows[0]!.id;
}

/**
 * Doble que se comporta como un proveedor real (no simulado) y extractivo:
 * solo cita pasajes recibidos. Opcionalmente intenta citar IDs ajenos para probar la verificación.
 */
export class ExtractiveDouble implements TextAI {
  readonly name = "double";
  readonly simulated = false;
  calls: Array<{ op: string; passages: string[]; history?: number }> = [];
  forgeCitation: string | null = null;
  failNext = 0;
  translateDrop = new Set<string>();
  breakNumbers = false;

  async answer(req: AnswerRequest) {
    this.calls.push({ op: "answer", passages: req.passages.map((p) => p.id), history: req.history.length });
    if (this.failNext > 0) {
      this.failNext--;
      throw Object.assign(new Error("fallo simulado"), { code: "ai_provider_error" });
    }
    const q = contentTokens(req.question);
    let best: { id: string; text: string; hits: number } | undefined;
    for (const p of req.passages) {
      const v = new Set(contentTokens(p.text));
      const hits = q.filter((t) => v.has(t)).length;
      if (!best || hits > best.hits) best = { id: p.id, text: p.text, hits };
    }
    if (req.mode === "explain" && req.passages[0]) return { answer: `Explicación: ${req.passages[0].text}`, citationIds: [req.passages[0].id], abstained: false, model: "double", simulated: false };
    if (!best || best.hits / Math.max(1, q.length) < 0.5) return { answer: "", citationIds: [], abstained: true, model: "double", simulated: false };
    const ids = [best.id, ...(this.forgeCitation ? [this.forgeCitation] : [])];
    return { answer: best.text, citationIds: ids, abstained: false, model: "double", simulated: false };
  }

  async activity(req: ActivityRequest) {
    this.calls.push({ op: "activity", passages: req.passages.map((p) => p.id) });
    const qs = req.passages.slice(0, 3).map((p, i) => ({
      id: `q${i + 1}`,
      prompt: `¿Qué dice el pasaje ${i + 1} del capítulo?`,
      options: [p.text.slice(0, 40), "Otra cosa"],
      correct: 0,
      explanation: p.text,
      passageId: p.id,
    }));
    return { questions: qs, model: "double", simulated: false };
  }

  async translate(req: TranslateRequest) {
    this.calls.push({ op: "translate", passages: req.items.map((i) => i.id) });
    if (this.failNext > 0) {
      this.failNext--;
      throw Object.assign(new Error("fallo simulado"), { code: "ai_provider_error" });
    }
    return {
      items: req.items
        .filter((i) => !this.translateDrop.has(i.id))
        .map((i) => ({ id: i.id, text: `[${req.targetLang}] ${this.breakNumbers ? i.text.replace(/\d/g, "9") : i.text}` })),
      model: "double",
      simulated: false,
    };
  }
}
