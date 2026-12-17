import pg from "pg";
import { getConfig } from "../config";

export interface Queryable {
  query<R extends Record<string, any> = Record<string, any>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: R[]; rowCount: number | null }>;
}

export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

// Postgres devuelve bigint/numeric como texto; los contadores de este dominio caben en number.
pg.types.setTypeParser(20, (v) => Number.parseInt(v, 10));

export function createDb(connectionString: string = getConfig().DATABASE_URL): Db {
  const pool = new pg.Pool({ connectionString, max: 10 });
  return {
    query: (sql, params) => pool.query(sql, params as any[]) as any,
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await fn({ query: (sql, params) => client.query(sql, params as any[]) as any });
        await client.query("commit");
        return result;
      } catch (err) {
        await client.query("rollback").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

const g = globalThis as unknown as { __libroVivoDb?: Db };

/** Pool compartido por proceso (sobrevive a recargas de Next.js en desarrollo). */
export function getDb(): Db {
  if (!g.__libroVivoDb) g.__libroVivoDb = createDb();
  return g.__libroVivoDb;
}

export async function one<R extends Record<string, any>>(q: Queryable, sql: string, params?: unknown[]): Promise<R | undefined> {
  const res = await q.query<R>(sql, params);
  return res.rows[0];
}
