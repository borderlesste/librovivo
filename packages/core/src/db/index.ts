import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { getConfig, repoRoot, type AppConfig } from "../config";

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

export function isSupabaseHost(host: string): boolean {
  return /(^|\.)supabase\.(co|com)$/i.test(host);
}

/**
 * Opciones del pool a partir de la URL y la configuración.
 * - Supabase exige SSL; con DATABASE_SSL_ROOT_CERT se verifica el servidor con ese certificado raíz.
 * - Sin certificado, un host de Supabase se rechaza con instrucciones (no se conecta sin verificar).
 * - Detecta valores de ejemplo sin rellenar.
 */
export function poolOptions(
  connectionString: string,
  cfg: Pick<AppConfig, "DATABASE_POOL_MAX" | "DATABASE_SSL_ROOT_CERT">,
  readFile: (p: string) => string = (p) => readFileSync(p, "utf8"),
): pg.PoolConfig {
  if (/\[[^\]]*\]|<[^>]*>/.test(connectionString)) {
    throw new Error("DATABASE_URL todavía tiene un valor de ejemplo entre [corchetes]. Cópiala completa desde Supabase → Connect → Session pooler y pon tu contraseña.");
  }
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL no es una URL de Postgres válida (si la contraseña tiene símbolos como @ # / ?, codifícalos: @ → %40).");
  }
  const max = Math.max(1, cfg.DATABASE_POOL_MAX || 10);
  // La conexión directa de Supabase (db.<ref>.supabase.co) solo tiene IPv6 y Vercel no sale por IPv6:
  // fallaría con ENETUNREACH sin más explicación.
  if (process.env.VERCEL && /^db\.[^.]+\.supabase\.co$/i.test(url.hostname)) {
    throw new Error("En Vercel, DATABASE_URL debe usar el pooler de Supabase (Connect → Transaction pooler, puerto 6543; o Session pooler, 5432): la conexión directa db.….supabase.co solo funciona por IPv6.");
  }
  const certPath = cfg.DATABASE_SSL_ROOT_CERT?.trim();
  const supabase = isSupabaseHost(url.hostname);
  const urlHasVerify = url.searchParams.get("sslmode") === "verify-full" && !!url.searchParams.get("sslrootcert");
  if (certPath) {
    // El certificado manda: se quitan los parámetros SSL de la URL para que no lo sustituyan.
    for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) url.searchParams.delete(k);
    const file = path.isAbsolute(certPath) ? certPath : path.join(repoRoot(), certPath);
    let ca: string;
    try {
      ca = readFile(file);
    } catch {
      throw new Error(`No se pudo leer DATABASE_SSL_ROOT_CERT (${certPath}). Descarga el certificado en Supabase → Database settings → SSL Configuration.`);
    }
    return { connectionString: url.toString(), max, ssl: { ca, rejectUnauthorized: true } };
  }
  if (supabase && !urlHasVerify) {
    throw new Error(
      "La base está en Supabase: define DATABASE_SSL_ROOT_CERT con el certificado raíz descargado de Database settings → SSL Configuration (la conexión se verificará con verify-full).",
    );
  }
  return { connectionString, max };
}

export function createDb(connectionString: string = getConfig().DATABASE_URL, cfg: AppConfig = getConfig()): Db {
  const pool = new pg.Pool(poolOptions(connectionString, cfg));
  // El pooler puede cerrar conexiones inactivas: se registra el código y el pool las reemplaza (sin tumbar el proceso).
  pool.on("error", (err: any) => console.error("[db] conexión inactiva cerrada:", err?.code ?? err?.name ?? "error"));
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
