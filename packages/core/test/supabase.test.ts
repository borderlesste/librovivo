import { createServer, type IncomingMessage, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { getDb, poolOptions } from "../src/db";
import { hardenPublicSchema, MIGRATIONS_DIR } from "../src/db/migrate";
import { assertS3Config, isSupabaseS3, S3Storage } from "../src/storage";

const POOLER = "postgres://postgres.vtpxvmbpwmzllwqxctzp:clave-de-prueba@aws-1-us-east-1.pooler.supabase.com:5432/postgres";

describe("Configuración tolerante a líneas vacías", () => {
  it("VAR= equivale al valor por defecto y los errores nombran la variable", () => {
    const c = loadConfig({ TRANSCRIPTION_PROVIDER: "", ADS_MODE: " ", QUOTA_QUESTIONS_PER_MONTH: "", AI_TEXT_PROVIDER: "freeai " });
    expect(c.TRANSCRIPTION_PROVIDER).toBe("mock");
    expect(c.ADS_MODE).toBe("mock");
    expect(c.QUOTA_QUESTIONS_PER_MONTH).toBe(20);
    expect(c.AI_TEXT_PROVIDER).toBe("freeai");
    expect(() => loadConfig({ ADS_MODE: "real" })).toThrow(/ADS_MODE/);
  });

  it("LV_STORAGE_DRIVER sustituye a STORAGE_DRIVER (Vercel Daemons)", () => {
    expect(loadConfig({ LV_STORAGE_DRIVER: "s3" }).STORAGE_DRIVER).toBe("s3");
    expect(loadConfig({ STORAGE_DRIVER: "local", LV_STORAGE_DRIVER: "s3" }).STORAGE_DRIVER).toBe("s3");
    expect(loadConfig({ STORAGE_DRIVER: "s3", LV_STORAGE_DRIVER: "" }).STORAGE_DRIVER).toBe("s3");
  });
});

describe("Conexión a Postgres en Supabase", () => {
  const cfg = (o: Record<string, string> = {}) => loadConfig({ DATABASE_POOL_MAX: "5", ...o });

  it("rechaza valores de ejemplo sin rellenar", () => {
    expect(() => poolOptions("postgres://postgres.ref:[TU-CONTRASEÑA]@host:5432/postgres", cfg())).toThrow(/corchetes/);
  });

  it("Supabase sin certificado raíz: no se conecta sin verificar y explica qué hacer", () => {
    expect(() => poolOptions(POOLER, cfg())).toThrow(/DATABASE_SSL_ROOT_CERT/);
    expect(() => poolOptions(`${POOLER}?sslmode=require`, cfg())).toThrow(/DATABASE_SSL_ROOT_CERT/);
  });

  it("con certificado raíz: SSL verificado y parámetros de la URL que no lo sustituyen", () => {
    const o = poolOptions(`${POOLER}?sslmode=require&uselibpqcompat=true`, cfg({ DATABASE_SSL_ROOT_CERT: "certs/prod-ca-2021.crt" }), () => "-----BEGIN CERTIFICATE-----x");
    expect(o.ssl).toEqual({ ca: "-----BEGIN CERTIFICATE-----x", rejectUnauthorized: true });
    expect(o.connectionString).not.toMatch(/sslmode|uselibpqcompat/);
    expect(o.max).toBe(5);
    expect(() => poolOptions(POOLER, cfg({ DATABASE_SSL_ROOT_CERT: "no-existe.crt" }), () => {
      throw new Error("ENOENT");
    })).toThrow(/No se pudo leer/);
  });

  it("acepta verify-full con sslrootcert en la propia URL y deja intacto el Postgres local", () => {
    expect(poolOptions(`${POOLER}?sslmode=verify-full&sslrootcert=/ruta/ca.crt`, cfg()).ssl).toBeUndefined();
    const local = poolOptions("postgres://postgres:postgres@localhost:5432/librovivo", cfg());
    expect(local).toEqual({ connectionString: "postgres://postgres:postgres@localhost:5432/librovivo", max: 5 });
  });
});

describe("Tablas cerradas a la API de datos de Supabase", () => {
  beforeAll(async () => {
    const db = getDb();
    // Simula los roles y permisos por defecto de un proyecto Supabase.
    for (const r of ["anon", "authenticated"]) {
      await db.query(`do $$ begin if not exists (select 1 from pg_roles where rolname = '${r}') then create role ${r} nologin; end if; end $$`);
    }
    await db.query("grant usage on schema public to anon, authenticated");
    await db.query("grant select, insert, update, delete on all tables in schema public to anon, authenticated");
    await db.query("alter table public.accounts disable row level security");
  });

  it("la migración 0002 y la salvaguarda cierran todas las tablas; el servidor sigue funcionando", async () => {
    const db = getDb();
    await db.query(await readFile(path.join(MIGRATIONS_DIR, "0002_cerrar_api_supabase.sql"), "utf8"));
    await db.query("alter table public.books disable row level security");
    const reopened = await hardenPublicSchema(db);
    expect(reopened).toEqual(["books"]);
    const noRls = await db.query("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relkind = 'r' and not relrowsecurity");
    expect(noRls.rows).toEqual([]);
    const grants = await db.query("select table_name from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon','authenticated')");
    expect(grants.rows).toEqual([]);
    // Con la clave publicable (rol anon) no se puede leer nada.
    await db.tx(async (q) => {
      await q.query("set local role anon");
      await expect(q.query("select * from public.accounts limit 1")).rejects.toMatchObject({ code: "42501" });
    }).catch((e) => {
      if (e?.code !== "42501") throw e;
    });
    // El servidor (dueño de las tablas) sigue leyendo y escribiendo.
    const r = await db.query("select count(*)::int as n from public.categories where account_id is null");
    expect(r.rows[0]!.n).toBe(6);
    // Tablas futuras: la salvaguarda también las cierra.
    await db.query("create table public.tabla_nueva_de_prueba (id int)");
    await db.query("grant select on public.tabla_nueva_de_prueba to anon");
    expect(await hardenPublicSchema(db)).toEqual(["tabla_nueva_de_prueba"]);
    expect((await db.query("select table_name from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'")).rows).toEqual([]);
    await db.query("drop table public.tabla_nueva_de_prueba");
  });
});

describe("Storage de Supabase por S3 (servidor S3 simulado)", () => {
  let server: Server;
  let endpoint = "";
  const objects = new Map<string, Buffer>();
  const seen: Array<{ method: string; url: string; headers: IncomingMessage["headers"] }> = [];

  beforeAll(async () => {
    server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      seen.push({ method: req.method!, url: req.url!, headers: req.headers });
      const url = new URL(req.url!, "http://x");
      const [, bucket, ...rest] = url.pathname.replace("/storage/v1/s3", "").split("/");
      const key = decodeURIComponent(rest.join("/"));
      if (bucket !== "libro-vivo-privado") {
        res.writeHead(404, { "content-type": "application/xml" });
        return res.end("<Error><Code>NoSuchBucket</Code><Message>no</Message></Error>");
      }
      if (req.method === "PUT") {
        objects.set(key, Buffer.concat(chunks));
        res.writeHead(200, { etag: '"x"' });
        return res.end();
      }
      const obj = objects.get(key);
      if (req.method === "DELETE") {
        objects.delete(key);
        res.writeHead(204);
        return res.end();
      }
      if (!obj) {
        res.writeHead(404, { "content-type": "application/xml" });
        return res.end(req.method === "HEAD" ? undefined : "<Error><Code>NoSuchKey</Code><Message>no</Message></Error>");
      }
      res.writeHead(200, { "content-length": String(obj.length), "content-type": "application/octet-stream", etag: '"x"' });
      return res.end(req.method === "HEAD" ? undefined : obj);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const port = (server.address() as any).port;
    endpoint = `http://127.0.0.1:${port}/storage/v1/s3`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const cfg = (o: Record<string, string> = {}) =>
    loadConfig({ STORAGE_DRIVER: "s3", S3_ENDPOINT: endpoint, S3_REGION: "us-east-1", S3_BUCKET: "libro-vivo-privado", S3_ACCESS_KEY_ID: "clave-id", S3_SECRET_ACCESS_KEY: "clave-secreta", ...o });

  it("reconoce el endpoint de Supabase y exige la configuración completa", () => {
    expect(isSupabaseS3("https://vtpxvmbpwmzllwqxctzp.storage.supabase.co/storage/v1/s3")).toBe(true);
    expect(() => assertS3Config(loadConfig({ STORAGE_DRIVER: "s3" }))).toThrow(/S3_ENDPOINT/);
    expect(() => assertS3Config(cfg({ S3_REGION: "[region]" }))).toThrow(/ejemplo/);
  });

  it("escribe, lee, comprueba y borra con rutas tipo path, firma y sin sumas CRC opcionales", async () => {
    const s = new S3Storage(cfg());
    const k = "accounts/a/books/b/original.epub";
    await s.put(k, new Uint8Array([1, 2, 3]), "application/epub+zip");
    expect(Array.from(await s.get(k))).toEqual([1, 2, 3]);
    expect(await s.exists(k)).toBe(true);
    await s.delete(k);
    expect(await s.exists(k)).toBe(false);
    await s.delete(k); // idempotente
    const put = seen.find((x) => x.method === "PUT")!;
    expect(put.url.split("?")[0]).toBe("/storage/v1/s3/libro-vivo-privado/accounts/a/books/b/original.epub");
    expect(put.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=clave-id\//);
    expect(Object.keys(put.headers).some((h) => h.startsWith("x-amz-checksum-"))).toBe(false);
    await expect(s.get("no/existe")).rejects.toMatchObject({ code: "not_found" });
  });

  it("bucket inexistente: mensaje claro", async () => {
    const s = new S3Storage(cfg({ S3_BUCKET: "otro-bucket" }));
    await expect(s.put("x/y", new Uint8Array([1]))).rejects.toThrow(/no existe/);
  });
});
