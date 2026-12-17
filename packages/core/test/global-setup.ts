import { createDb } from "../src/db";
import { migrate } from "../src/db/migrate";

/** Base de pruebas desechable: se recrea el esquema en cada ejecución. Nunca usa datos reales. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/librovivo_test";
  if (!/test/i.test(url)) throw new Error("TEST_DATABASE_URL debe apuntar a una base de pruebas (su nombre debe contener 'test').");
  const db = createDb(url);
  await db.query("drop schema if exists public cascade");
  await db.query("create schema public");
  await migrate(db);
  await db.close();
}
