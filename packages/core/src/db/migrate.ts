import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRootEnv } from "../config";
import { createDb, type Db } from "./index";

const here = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(here, "../../../../db/migrations");

/** Aplica en orden las migraciones pendientes, cada una en su transacción. */
export async function migrate(db: Db, dir = MIGRATIONS_DIR, log: (m: string) => void = () => undefined): Promise<string[]> {
  await db.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const applied = new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const done: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    await db.tx(async (q) => {
      await q.query(sql);
      await q.query("insert into schema_migrations(name) values ($1)", [file]);
    });
    log(`aplicada ${file}`);
    done.push(file);
  }
  await hardenPublicSchema(db);
  return done;
}

/**
 * Salvaguarda tras cada migración: ninguna tabla de public queda sin RLS ni con permisos para
 * los roles de la API de Supabase (anon, authenticated), aunque una migración futura lo olvide.
 */
export async function hardenPublicSchema(db: Db): Promise<string[]> {
  const open = (
    await db.query<{ t: string }>(
      `select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    )
  ).rows.map((r) => r.t);
  for (const t of open) await db.query(`alter table public."${t.replace(/"/g, '""')}" enable row level security`);
  const apiRoles = (await db.query<{ n: number }>("select count(*)::int as n from pg_roles where rolname in ('anon','authenticated')")).rows[0]?.n === 2;
  if (apiRoles) {
    await db.query("revoke all on all tables in schema public from anon, authenticated");
    await db.query("revoke all on all sequences in schema public from anon, authenticated");
  }
  return open;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  loadRootEnv(here);
  const db = createDb();
  migrate(db, MIGRATIONS_DIR, (m) => console.log(m))
    .then((done) => console.log(done.length ? `${done.length} migración(es) aplicada(s)` : "Base de datos al día"))
    .catch((err) => {
      // Mensaje corto y sin datos de conexión (la URL puede contener la contraseña).
      console.error(`✖ No se pudieron aplicar las migraciones: ${err?.code ? `${err.code} ` : ""}${err?.message ?? err}`);
      console.error("  Ejecuta pnpm infra:verificar para diagnosticar la conexión.");
      process.exitCode = 1;
    })
    .finally(() => db.close());
}
