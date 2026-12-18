import { AppError } from "../errors";
import { processAccountPurgeJob } from "../services/account";
import { processImportJob, processPurgeJob } from "../services/books";
import type { Ctx } from "../services/context";
import { processTranslateJob } from "../services/translation";
import { claimJob, failJob, type JobKind } from "./queue";

/** Procesa un trabajo. Devuelve false si no había ninguno listo. */
export async function runOnce(ctx: Ctx, kinds?: JobKind[]): Promise<boolean> {
  const job = await claimJob(ctx.db, kinds);
  if (!job) return false;
  try {
    if (job.kind === "import") await processImportJob(ctx, job);
    else if (job.kind === "translate") await processTranslateJob(ctx, job);
    else if (job.kind === "purge") await processPurgeJob(ctx, job);
    else if (job.kind === "purge_account") await processAccountPurgeJob(ctx, job);
  } catch (err: any) {
    // Errores no previstos: reintento acotado con espera exponencial.
    await failJob(ctx.db, job, err instanceof AppError ? err.code : String(err?.message ?? err), true);
  }
  return true;
}

/** Vacía la cola (pruebas y demo). Ignora la espera de reintentos si force=true. */
export async function drainJobs(ctx: Ctx, opts: { max?: number; force?: boolean } = {}): Promise<number> {
  let n = 0;
  for (; n < (opts.max ?? 200); n++) {
    if (opts.force) await ctx.db.query("update jobs set run_after = now() where status = 'queued'");
    if (!(await runOnce(ctx))) break;
  }
  return n;
}
