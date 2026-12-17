/**
 * Trabajador de Libro Vivo: procesa importaciones, traducciones y purgas en segundo plano,
 * separado del servidor web. Se puede ejecutar más de una instancia (FOR UPDATE SKIP LOCKED).
 */
import { defaultCtx, getConfig, getDb, runOnce } from "@libro-vivo/core";

let stopping = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const cfg = getConfig();
  const ctx = defaultCtx();
  console.log(`[trabajador] iniciado · IA=${cfg.AI_TEXT_PROVIDER} · libros reales con IA=${cfg.AI_REAL_BOOKS_ENABLED ? "sí" : "no"} · almacenamiento=${cfg.STORAGE_DRIVER}`);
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
