import { one, type Db, type Queryable } from "../db";

export type JobKind = "import" | "translate" | "purge" | "purge_account";

export interface Job {
  id: string;
  kind: JobKind;
  account_id: string;
  book_id: string | null;
  payload: Record<string, any>;
  status: string;
  attempts: number;
  max_attempts: number;
}

export async function enqueue(
  q: Queryable,
  job: { kind: JobKind; accountId: string; bookId?: string; payload?: Record<string, unknown>; key: string; maxAttempts?: number },
): Promise<string> {
  const row = await one<{ id: string }>(
    q,
    `insert into jobs(kind, account_id, book_id, payload, idempotency_key, max_attempts)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (idempotency_key) do update set updated_at = jobs.updated_at
     returning id`,
    [job.kind, job.accountId, job.bookId ?? null, JSON.stringify(job.payload ?? {}), job.key, job.maxAttempts ?? 5],
  );
  return row!.id;
}

/** Vuelve a poner en cola un trabajo fallido o terminado (reintento explícito del usuario). */
export async function requeue(q: Queryable, key: string): Promise<void> {
  await q.query(
    "update jobs set status = 'queued', attempts = 0, run_after = now(), last_error = null, updated_at = now() where idempotency_key = $1 and status in ('failed','done','cancelled')",
    [key],
  );
}

export async function claimJob(db: Db, kinds: JobKind[] = ["import", "translate", "purge", "purge_account"]): Promise<Job | undefined> {
  // Recupera trabajos bloqueados por un trabajador que murió.
  await db.query(
    "update jobs set status = 'queued', locked_at = null, updated_at = now() where status = 'running' and locked_at < now() - interval '10 minutes'",
  );
  return one<Job>(
    db,
    `update jobs set status = 'running', locked_at = now(), attempts = attempts + 1, updated_at = now()
      where id = (
        select id from jobs where status = 'queued' and run_after <= now() and kind = any($1)
        order by created_at for update skip locked limit 1)
      returning *`,
    [kinds],
  );
}

export async function completeJob(q: Queryable, id: string): Promise<void> {
  await q.query("update jobs set status = 'done', locked_at = null, last_error = null, updated_at = now() where id = $1", [id]);
}

export async function cancelJobs(q: Queryable, where: { bookId?: string; key?: string }): Promise<void> {
  if (where.key) {
    await q.query("update jobs set status = 'cancelled', updated_at = now() where idempotency_key = $1 and status in ('queued','running')", [where.key]);
  }
  if (where.bookId) {
    await q.query(
      "update jobs set status = 'cancelled', updated_at = now() where book_id = $1 and kind <> 'purge' and status in ('queued','running')",
      [where.bookId],
    );
  }
}

/** Devuelve true si queda definitivamente fallido. */
export async function failJob(q: Queryable, job: Job, error: string, retryable: boolean): Promise<boolean> {
  const final = !retryable || job.attempts >= job.max_attempts;
  const backoffSec = Math.min(300, 2 ** job.attempts);
  await q.query(
    `update jobs set status = $2, locked_at = null, last_error = $3, run_after = now() + ($4 || ' seconds')::interval, updated_at = now() where id = $1`,
    [job.id, final ? "failed" : "queued", error.slice(0, 500), String(backoffSec)],
  );
  return final;
}
