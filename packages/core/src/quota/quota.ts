import { quotaLimits, type QuotaLimits } from "../config";
import { one, type Db, type Queryable } from "../db";
import { AppError } from "../errors";

export type Resource = "imports" | "questions" | "voice_questions" | "translation_words" | "activities";

export const RESOURCES: Resource[] = ["imports", "questions", "voice_questions", "translation_words", "activities"];

/** Límite mensual del recurso; null = sin límite (IA gratuita). */
export function limitFor(resource: Resource, limits: QuotaLimits = quotaLimits()): number | null {
  switch (resource) {
    case "imports":
      return limits.imports;
    case "questions":
      return limits.questions;
    case "voice_questions":
      return limits.voiceQuestions;
    case "translation_words":
      return limits.translationWords;
    case "activities":
      return limits.activities;
  }
}

/** Periodo de cupo: mes calendario en UTC. */
export function periodOf(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function resetDate(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export interface Reservation {
  id: string;
  status: "reserved" | "settled" | "released";
  amount: number;
  resource: Resource;
  period: string;
}

/**
 * Reserva atómica e idempotente. La misma clave devuelve la misma reserva;
 * una reserva liberada (fallo) con la misma clave se reactiva si cabe.
 */
export async function reserveQuota(
  db: Db,
  accountId: string,
  resource: Resource,
  amount: number,
  idemKey: string,
  opts: { now?: Date; limits?: QuotaLimits } = {},
): Promise<Reservation> {
  if (amount <= 0) throw new AppError("invalid_input", "Cantidad de cupo no válida");
  const limit = limitFor(resource, opts.limits);
  const period = periodOf(opts.now);
  return db.tx(async (q) => {
    const existing = await one<any>(q, "select * from quota_reservations where idem_key = $1 for update", [idemKey]);
    if (existing && existing.account_id !== accountId) throw new AppError("conflict", "Clave de reserva en uso");
    if (existing && existing.status !== "released") return toReservation(existing);

    await q.query(
      "insert into quota_usage(account_id, period, resource) values ($1, $2, $3) on conflict do nothing",
      [accountId, existing?.period ?? period, resource],
    );
    const usePeriod = existing?.period ?? period;
    const upd = await q.query(
      `update quota_usage set reserved = reserved + $4
        where account_id = $1 and period = $2 and resource = $3 and ($5::int is null or used + reserved + $4 <= $5::int)
        returning used, reserved`,
      [accountId, usePeriod, resource, amount, limit],
    );
    if (upd.rowCount === 0) {
      throw new AppError("quota_exceeded", "Alcanzaste el cupo gratuito de este mes.", 429, {
        resource,
        resetAt: resetDate(opts.now).toISOString(),
      });
    }
    if (existing) {
      const row = await one<any>(
        q,
        "update quota_reservations set status = 'reserved', amount = $2, settled = null, updated_at = now() where id = $1 returning *",
        [existing.id, amount],
      );
      return toReservation(row);
    }
    const row = await one<any>(
      q,
      `insert into quota_reservations(account_id, period, resource, amount, status, idem_key)
       values ($1, $2, $3, $4, 'reserved', $5) returning *`,
      [accountId, period, resource, amount, idemKey],
    );
    return toReservation(row);
  });
}

/** Liquida lo realmente usado (≤ reservado). Idempotente. */
export async function settleQuota(db: Db | Queryable, reservationId: string, actual?: number): Promise<void> {
  const run = async (q: Queryable) => {
    const r = await one<any>(
      q,
      "update quota_reservations set status = 'settled', settled = least(amount, coalesce($2, amount)), updated_at = now() where id = $1 and status = 'reserved' returning *",
      [reservationId, actual ?? null],
    );
    if (!r) return;
    await q.query(
      "update quota_usage set reserved = greatest(0, reserved - $4), used = used + $5 where account_id = $1 and period = $2 and resource = $3",
      [r.account_id, r.period, r.resource, r.amount, r.settled],
    );
  };
  if ("tx" in db) await db.tx(run);
  else await run(db);
}

/** Libera la reserva (fallo técnico o abstención). Idempotente. */
export async function releaseQuota(db: Db | Queryable, reservationId: string): Promise<void> {
  const run = async (q: Queryable) => {
    const r = await one<any>(
      q,
      "update quota_reservations set status = 'released', updated_at = now() where id = $1 and status = 'reserved' returning *",
      [reservationId],
    );
    if (!r) return;
    await q.query(
      "update quota_usage set reserved = greatest(0, reserved - $4) where account_id = $1 and period = $2 and resource = $3",
      [r.account_id, r.period, r.resource, r.amount],
    );
  };
  if ("tx" in db) await db.tx(run);
  else await run(db);
}

export interface QuotaItem {
  resource: Resource;
  used: number;
  reserved: number;
  /** null = sin límite mensual */
  limit: number | null;
  remaining: number | null;
}

export interface QuotaSummary {
  period: string;
  resetAt: string;
  items: Record<Resource, QuotaItem>;
  activeBooks: { used: number; limit: number };
}

export async function quotaSummary(q: Queryable, accountId: string, now = new Date(), limits = quotaLimits()): Promise<QuotaSummary> {
  const period = periodOf(now);
  const rows = (await q.query<any>("select resource, used, reserved from quota_usage where account_id = $1 and period = $2", [accountId, period])).rows;
  const items = {} as Record<Resource, QuotaItem>;
  for (const r of RESOURCES) {
    const row = rows.find((x) => x.resource === r);
    const used = row?.used ?? 0;
    const reserved = row?.reserved ?? 0;
    const limit = limitFor(r, limits);
    items[r] = { resource: r, used, reserved, limit, remaining: limit === null ? null : Math.max(0, limit - used - reserved) };
  }
  const active = await one<{ n: number }>(
    q,
    "select count(*)::int as n from books where account_id = $1 and deleted_at is null and not is_sample and status in ('preparing','ready')",
    [accountId],
  );
  return { period, resetAt: resetDate(now).toISOString(), items, activeBooks: { used: active?.n ?? 0, limit: limits.activeBooks } };
}

function toReservation(row: any): Reservation {
  return { id: row.id, status: row.status, amount: row.amount, resource: row.resource, period: row.period };
}
