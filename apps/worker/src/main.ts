/**
 * Trabajador de Libro Vivo: procesa importaciones, traducciones y purgas en segundo plano,
 * separado del servidor web. Se puede ejecutar más de una instancia (FOR UPDATE SKIP LOCKED).
 */
import { ai, defaultCtx, getConfig, getDb, loadRootEnv, runOnce } from "@libro-vivo/core";

loadRootEnv();

let stopping = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const cfg = getConfig();
  const ctx = defaultCtx();
  const blockers = ai.realBooksBlockers(cfg);
  console.log(
    `[trabajador] iniciado · IA=${cfg.AI_TEXT_PROVIDER} · libros reales con IA=${blockers.length ? "no" : "sí, con consentimiento de cada usuario"} · almacenamiento=${cfg.STORAGE_DRIVER}`,
  );
  if (cfg.AI_TEXT_PROVIDER === "freeai") {
    // Nunca se imprime la clave: solo si existe y qué modelo o ruta se usa.
    const auto = ai.isAutoRoute(cfg.FREEAI_TEXT_MODEL ?? "");
    console.log(
      `[trabajador] FreeAI · ${auto ? `ruta automática=${cfg.FREEAI_TEXT_MODEL} (${cfg.FREEAI_ALLOW_AUTO_ROUTE ? "permitida" : "NO permitida: falta FREEAI_ALLOW_AUTO_ROUTE=true"})` : `modelo=${cfg.FREEAI_TEXT_MODEL || "(sin fijar)"}`} · clave=${cfg.FREEAI_API_KEY ? "configurada" : "falta"}`,
    );
    if (cfg.AI_REAL_BOOKS_ENABLED && blockers.length) console.log(`[trabajador] libros reales bloqueados: ${blockers.join("; ")}`);
  }
  while (!stopping) {
    try {
      const worked = await runOnce(ctx);
      if (!worked) await sleep(cfg.WORKER_POLL_MS);
    } catch (err) {
      // Nunca se registra contenido de libros: solo el tipo de error.
      console.error("[trabajador] error:", (err as Error)?.name ?? "Error", (err as any)?.code ?? "");
      await sleep(cfg.WORKER_POLL_MS * 2);
    }
  }
  await getDb().close();
  console.log("[trabajador] detenido");
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    stopping = true;
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
