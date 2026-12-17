import { loadConfig } from "../src/config";
import { createDb } from "../src/db";
import { migrate } from "../src/db/migrate";

/** Base de pruebas desechable: se recrea el esquema en cada ejecución. Nunca usa datos reales. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/librovivo_test";
  if (!/test/i.test(url)) throw new Error("TEST_DATABASE_URL debe apuntar a una base de pruebas (su nombre debe contener 'test').");
  // Las pruebas borran el esquema: nunca contra Supabase ni otro servidor remoto.
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(host)) {
    throw new Error(`TEST_DATABASE_URL apunta a ${host}: las pruebas solo se ejecutan contra un Postgres local (docker compose).`);
  }
  const db = createDb(url, loadConfig({ ...process.env, DATABASE_POOL_MAX: "2", DATABASE_SSL_ROOT_CERT: "" }));
  await db.query("drop schema if exists public cascade");
  await db.query("create schema public");
  await migrate(db);
  await db.close();
}
