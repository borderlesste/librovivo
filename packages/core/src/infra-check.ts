/**
 * pnpm infra:verificar — comprueba la infraestructura configurada en .env (Supabase o local):
 *  1. Conexión a Postgres (SSL verificado con certificado raíz en Supabase).
 *  2. Migraciones aplicadas.
 *  3. Ninguna tabla de public expuesta a la API de datos (RLS activo y sin permisos para anon/authenticated).
 *  4. Almacenamiento: escribir, leer, comprobar y borrar un objeto de prueba.
 * No imprime contraseñas ni claves.
 */
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { getConfig, loadRootEnv, repoRoot } from "./config";
import { createDb, isSupabaseHost } from "./db";
import { MIGRATIONS_DIR } from "./db/migrate";
import { setMetricSink } from "./metrics";
import { getStorage } from "./storage";

type Line = { ok: boolean; title: string; detail: string };

/** Pista concreta según el error de conexión (sin repetir la URL ni la contraseña). */
export function connectionHint(err: any, host: string): string {
  const code = String(err?.code ?? "");
  const direct = /^db\.[a-z0-9]+\.supabase\.co$/i.test(host);
  if (direct && ["ENOTFOUND", "ENETUNREACH", "EHOSTUNREACH", "ETIMEDOUT", "EADDRNOTAVAIL", "ECONNREFUSED"].includes(code)) {
    return " → La conexión directa de Supabase usa IPv6 y tu red probablemente no lo tiene. Usa la URL de Connect → Session pooler (aws-…pooler.supabase.com:5432, usuario postgres.<ref>).";
  }
  if (code === "28P01") return " → Contraseña incorrecta: revísala o restablécela en Database settings (codifica símbolos como @ → %40).";
  if (code === "ENOTFOUND") return " → No se encuentra el servidor: revisa el host de DATABASE_URL.";
  if (/SELF_SIGNED|UNABLE_TO_VERIFY|CERT_|ERR_TLS_CERT_ALTNAME/.test(code) || /certificate/i.test(String(err?.message))) {
    return " → No se pudo verificar el certificado: usa el de Database settings → SSL Configuration en DATABASE_SSL_ROOT_CERT.";
  }
  if (code === "XX000" && /tenant|user not found/i.test(String(err?.message))) return " → En el pooler el usuario es postgres.<ref-del-proyecto>, no solo postgres.";
  return "";
}
const lines: Line[] = [];
const add = (ok: boolean, title: string, detail: string) => {
  lines.push({ ok, title, detail });
  console.log(`${ok ? "✔" : "✖"} ${title} — ${detail}`);
};

async function main() {
  setMetricSink(async () => undefined);
  loadRootEnv(repoRoot());
  const cfg = getConfig();
  let host = "(desconocido)";
  try {
    host = new URL(cfg.DATABASE_URL).hostname;
  } catch {
    /* lo informa createDb */
  }
  const supa = isSupabaseHost(host) || /supabase\.(co|com)|postgres\.[a-z0-9]{20}[:@]/i.test(cfg.DATABASE_URL);
  const kind = supa ? (/pooler/i.test(cfg.DATABASE_URL) || cfg.DATABASE_URL.includes("[HOST") ? "Supabase (pooler)" : "Supabase") : "Postgres local/propio";

  // 1) Base de datos
  let db: ReturnType<typeof createDb> | undefined;
  try {
    db = createDb(cfg.DATABASE_URL, cfg);
    const v = (await db.query<{ v: string; u: string }>("select current_setting('server_version') as v, current_user as u")).rows[0]!;
    const ssl = (await db.query<{ ssl: boolean }>("select coalesce((select ssl from pg_stat_ssl where pid = pg_backend_pid()), false) as ssl")).rows[0]?.ssl;
    add(true, "Conexión a Postgres", `${kind} · Postgres ${v.v} · usuario ${v.u.split(".")[0]} · SSL ${cfg.DATABASE_SSL_ROOT_CERT ? "verificado con certificado raíz" : ssl ? "activo" : "no"} · pool máx. ${cfg.DATABASE_POOL_MAX}`);
  } catch (err: any) {
    add(false, "Conexión a Postgres", `${kind}: ${err?.code ? `${err.code} ` : ""}${err?.message ?? err}${connectionHint(err, host)}`);
  }

  if (db) {
    // 2) Migraciones
    try {
      const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
      const has = (await db.query<{ e: boolean }>("select to_regclass('public.schema_migrations') is not null as e")).rows[0]?.e;
      const applied = has ? new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name)) : new Set<string>();
      const pending = files.filter((f) => !applied.has(f));
      add(pending.length === 0, "Migraciones", pending.length ? `pendientes: ${pending.join(", ")} → ejecuta pnpm db:migrate` : `${files.length} aplicadas`);
    } catch (err: any) {
      add(false, "Migraciones", err?.message ?? String(err));
    }

    // 3) Exposición por la API de datos de Supabase
    try {
      const noRls = (
        await db.query<{ t: string }>(
          "select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity",
        )
      ).rows.map((r) => r.t);
      const grants = (
        await db.query<{ t: string; g: string }>(
          "select distinct table_name as t, grantee as g from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon','authenticated')",
        )
      ).rows;
      const ok = noRls.length === 0 && grants.length === 0;
      add(
        ok,
        "Tablas cerradas a la API pública",
        ok ? "RLS activo en todas las tablas y sin permisos para anon/authenticated" : `${noRls.length ? `sin RLS: ${noRls.join(", ")}. ` : ""}${grants.length ? `con permisos públicos: ${grants.map((x) => `${x.t}(${x.g})`).join(", ")}. ` : ""}Ejecuta pnpm db:migrate`,
      );
    } catch (err: any) {
      add(false, "Tablas cerradas a la API pública", err?.message ?? String(err));
    }
    await db.close().catch(() => undefined);
  }

  // 4) Almacenamiento
  const key = `healthcheck/${randomUUID()}.txt`;
  const body = new TextEncoder().encode(`libro-vivo ${new Date().toISOString()}`);
  try {
    const storage = getStorage(cfg);
    await storage.put(key, body, "text/plain");
    const back = await storage.get(key);
    const same = back.byteLength === body.byteLength && back.every((b, i) => b === body[i]);
    const existed = await storage.exists(key);
    await storage.delete(key);
    const gone = !(await storage.exists(key));
    const where = cfg.STORAGE_DRIVER === "s3" ? `S3 ${new URL(cfg.S3_ENDPOINT!).host} · bucket ${cfg.S3_BUCKET}` : `carpeta local ${cfg.STORAGE_LOCAL_DIR}`;
    add(same && existed && gone, "Almacenamiento privado", same && existed && gone ? `${where} · escribir, leer, comprobar y borrar: correcto` : `${where} · lectura ${same ? "ok" : "distinta"}, existe ${existed}, borrado ${gone}`);
  } catch (err: any) {
    add(false, "Almacenamiento privado", err?.message ?? String(err));
  }

  const failed = lines.filter((l) => !l.ok).length;
  console.log(failed ? `\n${failed} comprobación(es) con problemas.` : "\nInfraestructura lista.");
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error(`✖ ${err?.message ?? err}`);
  process.exit(1);
});
