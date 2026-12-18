import { randomUUID } from "node:crypto";
import { one, type Queryable } from "../db";
import { AppError } from "../errors";
import { completeJob, enqueue, failJob, type Job } from "../jobs/queue";
import { recordMetric } from "../metrics";
import { hashPassword, verifyPassword } from "./auth";
import type { Ctx } from "./context";

/**
 * Eliminación de cuenta (requisito de Google Play: desde la app y desde una página web pública).
 *
 * Al pedirla, la cuenta queda cerrada enseguida: se borran las sesiones, el correo queda libre,
 * la contraseña deja de servir, los libros dejan de verse y se cancelan los trabajos pendientes.
 * Después, el trabajador ejecuta 'purge_account': borra archivos y portadas del almacenamiento
 * (comprobando que ya no existen, con reintentos), y luego borra la fila de la cuenta, con todo
 * lo que cuelga de ella: libros, texto, progreso, conversaciones, actividades, traducciones,
 * glosarios, categorías propias, cupos y consentimientos.
 *
 * Lo único que queda, sin ningún dato personal: métricas agregadas (nunca llevaron cuenta ni
 * contenido) y los reportes de respuestas de IA reducidos a motivo, tipo y fecha.
 */

interface AccountRow {
  id: string;
  email: string;
  password_hash: string;
  deleted_at: Date | null;
}

export interface DeletionResult {
  deleted: true;
  /** El borrado definitivo de archivos y datos corre en segundo plano y suele tardar minutos. */
  purge: "pending" | "done";
}

async function closeAccount(ctx: Ctx, account: AccountRow, via: "app" | "web"): Promise<DeletionResult> {
  // Contraseña inutilizable: un hash nuevo de bytes aleatorios que nadie conoce.
  const unusable = await hashPassword(randomUUID() + randomUUID());
  await ctx.db.tx(async (q) => {
    const locked = await one<AccountRow>(q, "select id, deleted_at from accounts where id = $1 for update", [account.id]);
    if (!locked || locked.deleted_at) return;
    await q.query("delete from sessions where account_id = $1", [account.id]);
    await q.query(
      `update accounts set deleted_at = now(), email = $2, password_hash = $3,
              ai_consent_at = null, ai_consent_version = null, ai_consent_age_confirmed = false
        where id = $1`,
      [account.id, `eliminada-${account.id}@cuenta-eliminada.invalid`, unusable],
    );
    // Acceso retirado de inmediato a todos los libros.
    await q.query(
      "update books set deleted_at = coalesce(deleted_at, now()), purge_status = coalesce(purge_status, 'pending'), updated_at = now() where account_id = $1",
      [account.id],
    );
    await q.query("update translations set status = 'cancelled', updated_at = now() where account_id = $1 and status in ('queued','running')", [account.id]);
    await q.query(
      "update jobs set status = 'cancelled', updated_at = now() where account_id = $1 and kind in ('import','translate') and status in ('queued','running')",
      [account.id],
    );
    // Reportes de IA: se quitan enseguida la copia de la respuesta y la nota.
    await q.query("update ai_reports set content = null, note = null where account_id = $1", [account.id]);
    await enqueue(q, { kind: "purge_account", accountId: account.id, key: `purge_account:${account.id}`, maxAttempts: 20 });
  });
  await recordMetric("account_deleted", 1, { op: via });
  return { deleted: true, purge: "pending" };
}

/** Desde la app: la sesión identifica la cuenta; se vuelve a pedir la contraseña. */
export async function deleteAccount(ctx: Ctx, accountId: string, input: { password: unknown; confirm: unknown }): Promise<DeletionResult> {
  if (input.confirm !== true) throw new AppError("invalid_input", "Confirma que quieres eliminar tu cuenta.");
  const account = await one<AccountRow>(ctx.db, "select id, email, password_hash, deleted_at from accounts where id = $1", [accountId]);
  if (!account || account.deleted_at) throw new AppError("unauthorized", "Inicia sesión para continuar.");
  if (!(await verifyPassword(String(input.password ?? ""), account.password_hash))) {
    throw new AppError("forbidden", "La contraseña no es correcta.");
  }
  return closeAccount(ctx, account, "app");
}

/**
 * Desde la página web pública /eliminar-cuenta (sin la app instalada): correo y contraseña.
 * Responde igual si el correo no existe o la contraseña falla, para no revelar cuentas.
 */
export async function deleteAccountWithCredentials(ctx: Ctx, input: { email: unknown; password: unknown; confirm: unknown }): Promise<DeletionResult> {
  if (input.confirm !== true) throw new AppError("invalid_input", "Confirma que quieres eliminar tu cuenta.");
  const email = String(input.email ?? "").trim().toLowerCase();
  const account = email.length > 0 && email.length <= 200
    ? await one<AccountRow>(ctx.db, "select id, email, password_hash, deleted_at from accounts where email = $1 and deleted_at is null", [email])
    : undefined;
  const ok = account ? await verifyPassword(String(input.password ?? ""), account.password_hash) : (await hashPassword("x"), false);
  if (!account || !ok) throw new AppError("unauthorized", "Correo o contraseña incorrectos.");
  return closeAccount(ctx, account, "web");
}

/** Trabajador: borra archivos (verificando), luego la cuenta y todo lo que depende de ella. */
export async function processAccountPurgeJob(ctx: Ctx, job: Job): Promise<void> {
  const account = await one<AccountRow>(ctx.db, "select id, deleted_at from accounts where id = $1", [job.account_id]);
  if (!account) {
    await completeJob(ctx.db, job.id);
    return;
  }
  if (!account.deleted_at) {
    // Nunca se purga una cuenta activa (por ejemplo, un trabajo creado a mano por error).
    await failJob(ctx.db, job, "account_not_closed", false);
    return;
  }
  const keys = (
    await ctx.db.query<{ file_key: string | null; cover_key: string | null }>("select file_key, cover_key from books where account_id = $1", [account.id])
  ).rows.flatMap((b) => [b.file_key, b.cover_key]).filter((k): k is string => !!k);
  try {
    for (const key of keys) {
      await ctx.storage.delete(key);
      if (await ctx.storage.exists(key)) throw new AppError("storage_error", "El objeto sigue existiendo");
    }
  } catch (err: any) {
    await failJob(ctx.db, job, err?.code ?? "storage_error", true);
    return;
  }
  await ctx.db.tx(async (q) => {
    // Reportes de IA: quedan anónimos (motivo, tipo y fecha). Se sueltan antes de borrar los libros
    // para que las cascadas no choquen entre sí.
    await q.query(
      "update ai_reports set content = null, note = null, account_id = null, book_id = null, message_id = null, activity_id = null where account_id = $1",
      [account.id],
    );
    // Trabajos de la cuenta, incluido este mismo: no queda ni el identificador de la cuenta.
    await q.query("delete from jobs where account_id = $1", [account.id]);
    await q.query("delete from books where account_id = $1", [account.id]);
    await q.query("delete from accounts where id = $1", [account.id]);
    const left = await one<{ n: number }>(
      q,
      `select (select count(*) from accounts where id = $1) + (select count(*) from books where account_id = $1)
            + (select count(*) from conversations where account_id = $1) + (select count(*) from translations where account_id = $1)
            + (select count(*) from categories where account_id = $1) + (select count(*) from quota_usage where account_id = $1) as n`,
      [account.id],
    );
    if ((left?.n ?? 0) > 0) throw new AppError("storage_error", "La purga de la cuenta no quedó completa");
  });
}

/** Estado del borrado (para pruebas y soporte). */
export async function accountPurgeStatus(q: Queryable, accountId: string): Promise<"active" | "pending" | "done"> {
  const row = await one<{ deleted_at: Date | null }>(q, "select deleted_at from accounts where id = $1", [accountId]);
  if (!row) return "done";
  return row.deleted_at ? "pending" : "active";
}
