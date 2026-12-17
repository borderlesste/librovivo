/**
 * Herramientas de FreeAI para el responsable del proyecto (se ejecutan en tu equipo, con tu .env):
 *   pnpm freeai:modelos   → modelos que la API expone (si ofrece /models) y aviso si el configurado no aparece
 *   pnpm freeai:validar   → validación de la sección 8 con los EPUB ficticios; escribe docs/freeai-resultados-AAAA-MM-DD.md
 * La clave se lee de FREEAI_API_KEY (.env). Nunca se imprime ni se escribe en el informe.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, loadRootEnv } from "../config";
import { setMetricSink } from "../metrics";
import { FreeAiText, isAutoRoute } from "./freeai";
import { renderReport, runFreeAiValidation } from "./freeai-validation";
import { realBooksBlockers } from "./index";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "../../../..");

function fail(msg: string): never {
  console.error(`✖ ${msg}`);
  process.exit(2);
}

async function main() {
  // La validación no necesita base de datos: las métricas van a la consola en forma agregada.
  setMetricSink(async () => undefined);
  loadRootEnv(ROOT);
  const cfg = loadConfig();
  const cmd = process.argv[2];
  const key = cfg.FREEAI_API_KEY ?? "";
  if (!key) fail("Falta FREEAI_API_KEY en el .env de la raíz (no la pegues en ningún chat ni la subas a git).");
  if (!/^[A-Za-z0-9_\-.]{16,}$/.test(key)) fail("FREEAI_API_KEY no parece un token válido (revisa espacios o comillas).");

  if (cmd === "modelos") {
    const probe = new FreeAiText({ apiKey: key, model: "comprobacion/listado", timeoutMs: 20_000, maxConcurrency: 1, maxRequestsPerMinute: 10, maxRetries: 0 });
    const r = await probe.listModels();
    if (!r.available) {
      console.log(`La API no ofrece /models (estado ${r.status || "sin conexión"}). Consulta https://www.freeai.com/models y copia el identificador exacto.`);
      return;
    }
    const chosen = cfg.FREEAI_TEXT_MODEL ?? "";
    console.log(`${r.ids.length} modelos expuestos por la API (excluidas las rutas automáticas):`);
    for (const id of r.ids.filter((i) => !isAutoRoute(i))) console.log(`  ${id === chosen ? "→" : " "} ${id}`);
    if (chosen && !r.ids.includes(chosen)) console.log(`\nAviso: FREEAI_TEXT_MODEL («${chosen}») no aparece en la lista actual.`);
    console.log("\nAntes de elegir, verifica en https://www.freeai.com/models que el modelo NO tenga la marca «May train on prompts».");
    return;
  }

  if (cmd === "validar") {
    const model = cfg.FREEAI_TEXT_MODEL ?? "";
    if (!model) fail("Falta FREEAI_TEXT_MODEL: elige un modelo de texto multilingüe explícito (pnpm freeai:modelos).");
    if (isAutoRoute(model)) fail(`«${model}» es una ruta automática (cambia de modelo y de proveedor). Usa un modelo explícito; «auto/coding:free» es el ejemplo de código de FreeAI, no sirve para lectura ni traducción.`);
    console.log(`Validando FreeAI con «${model}» y solo material ficticio…`);
    const report = await runFreeAiValidation({
      apiKey: key,
      model,
      timeoutMs: Math.max(cfg.FREEAI_TIMEOUT_MS, 60_000),
      maxConcurrency: cfg.FREEAI_MAX_CONCURRENCY,
      maxRequestsPerMinute: cfg.FREEAI_MAX_REQUESTS_PER_MINUTE,
    });
    const file = path.join(ROOT, "docs", `freeai-resultados-${report.date.slice(0, 10)}.md`);
    writeFileSync(file, renderReport(report));
    for (const c of report.checks) console.log(`${c.ok ? "✔" : "✖"} ${c.title} — ${c.detail}`);
    console.log(`\nModelos declarados: ${report.observedModels.join(", ")} · fijado: ${report.pinned ? "sí" : "no"}`);
    console.log(`Resultado técnico: ${report.passed ? "APROBADO" : "NO APROBADO"} · informe: ${path.relative(ROOT, file)}`);
    const blockers = realBooksBlockers(cfg);
    if (blockers.length) console.log(`\nLibros reales siguen desactivados: ${blockers.join("; ")}.`);
    process.exitCode = report.passed ? 0 : 1;
    return;
  }

  fail("Uso: pnpm freeai:validar | pnpm freeai:modelos");
}

main().catch((err) => {
  console.error(`✖ ${err?.code ?? "error"}: ${err?.message ?? err}`);
  process.exit(1);
});
