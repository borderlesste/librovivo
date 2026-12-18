/**
 * Herramientas de FreeAI para el responsable del proyecto (se ejecutan en tu equipo, con tu .env):
 *   pnpm freeai:modelos   → modelos que la API expone (si ofrece /models) y aviso si el configurado no aparece
 *   pnpm freeai:probar [ID…] → prueba identificadores de modelo con una solicitud mínima (sin texto de libros)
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

  if (cmd === "probar") {
    // Candidatos sin la marca «May train on prompts» en freeai.com/models (revisión 17-12-2026), en los formatos que lista cada proveedor.
    const defaults = [
      "deepseek/deepseek-v3.2",
      "deepseek-v3.2",
      "deepseek-ai/deepseek-v3.2-maas",
      "mistralai/mistral-large-2512",
      "mistral-large-2512",
      "qwen/qwen3.5-397b-a17b:free",
      "Qwen/Qwen3.5-397B-A17B",
      "openai/gpt-oss-120b",
      "llama-3.3-70b-instruct",
      "meta-llama/Llama-3.3-70B-Instruct-Turbo",
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      "gemini-2.5-flash",
    ];
    const args = process.argv.slice(3).filter((a) => a !== "--");
    const ids = args.length ? args : cfg.FREEAI_ALLOW_AUTO_ROUTE ? ["auto/coding:free", ...defaults] : defaults;
    console.log(`Probando ${ids.length} identificador(es) con una solicitud mínima («di listo»), sin contenido de libros…\n`);
    const ok: string[] = [];
    for (const id of ids) {
      if (isAutoRoute(id) && !cfg.FREEAI_ALLOW_AUTO_ROUTE) {
        console.log(`✖ ${id} — ruta automática: requiere FREEAI_ALLOW_AUTO_ROUTE=true`);
        continue;
      }
      const auto = isAutoRoute(id);
      const ai = new FreeAiText({ apiKey: key, model: id, timeoutMs: 45_000, maxConcurrency: 1, maxRequestsPerMinute: 20, maxRetries: 1, allowAutoRoute: auto });
      const t = Date.now();
      try {
        const r = await ai.chat("Responde solo con la palabra: listo", "Di «listo».", "probe", { allowModelMismatch: true });
        const pinned = r.model === id;
        if (pinned || auto) ok.push(id);
        console.log(
          auto
            ? `✔ ${id} — responde (${Date.now() - t} ms) · ruta automática; esta vez respondió «${r.model || "(no declarado)"}»`
            : `${pinned ? "✔" : "⚠"} ${id} — responde (${Date.now() - t} ms) · modelo declarado: «${r.model || "(ninguno)"}»${pinned ? "" : " → NO coincide: el modelo cambiaría"}`,
        );
      } catch (err: any) {
        const st = err?.details?.providerStatus ? `HTTP ${err.details.providerStatus}` : (err?.code ?? "error");
        console.log(`✖ ${id} — ${st}${err?.details?.providerMessage ? ` · FreeAI dice: «${err.details.providerMessage}»` : ` · ${err?.message ?? ""}`}`);
      }
    }
    console.log(
      ok.length
        ? `\nUtilizables: ${ok.join(", ")}.\nPon uno en FREEAI_TEXT_MODEL y ejecuta pnpm freeai:validar.`
        : "\nNingún identificador utilizable. Si FreeAI solo admite auto/coding:free, define FREEAI_ALLOW_AUTO_ROUTE=true y vuelve a probar.",
    );
    process.exitCode = ok.length ? 0 : 1;
    return;
  }

  if (cmd === "validar") {
    const model = cfg.FREEAI_TEXT_MODEL ?? "";
    if (!model) fail("Falta FREEAI_TEXT_MODEL: elige un modelo de texto multilingüe explícito (pnpm freeai:modelos).");
    if (isAutoRoute(model) && !cfg.FREEAI_ALLOW_AUTO_ROUTE) {
      fail(`«${model}» es una ruta automática (cambia de modelo). La sección 8 revisada la permite: define FREEAI_ALLOW_AUTO_ROUTE=true en .env.`);
    }
    console.log(`Validando FreeAI con «${model}» y solo material ficticio…`);
    const report = await runFreeAiValidation({
      apiKey: key,
      model,
      timeoutMs: Math.max(cfg.FREEAI_TIMEOUT_MS, 60_000),
      longTimeoutMs: Math.max(cfg.FREEAI_LONG_TIMEOUT_MS, 90_000),
      maxConcurrency: cfg.FREEAI_MAX_CONCURRENCY,
      maxRequestsPerMinute: cfg.FREEAI_MAX_REQUESTS_PER_MINUTE,
      allowAutoRoute: cfg.FREEAI_ALLOW_AUTO_ROUTE,
    });
    const file = path.join(ROOT, "docs", `freeai-resultados-${report.date.slice(0, 10)}.md`);
    writeFileSync(file, renderReport(report));
    for (const c of report.checks) console.log(`${c.ok ? "✔" : "✖"} ${c.title} — ${c.detail}`);
    console.log(`\nModelos que respondieron: ${report.observedModels.join(", ")}${report.routing === "auto" ? " (ruta automática)" : ` · fijado: ${report.pinned ? "sí" : "no"}`}`);
    console.log(`Resultado técnico: ${report.passed ? "APROBADO" : "NO APROBADO"} · informe: ${path.relative(ROOT, file)}`);
    const blockers = realBooksBlockers(cfg);
    if (blockers.length) console.log(`\nLibros reales desactivados: ${blockers.join("; ")}.`);
    else console.log("\nLibros reales: habilitados en el servidor; cada usuario debe aceptar el aviso de IA en la app antes de usarla.");
    process.exitCode = report.passed ? 0 : 1;
    return;
  }

  fail("Uso: pnpm freeai:validar | pnpm freeai:modelos | pnpm freeai:probar [ID…]");
}

main().catch((err) => {
  console.error(`✖ ${err?.code ?? "error"}: ${err?.message ?? err}`);
  process.exit(1);
});
