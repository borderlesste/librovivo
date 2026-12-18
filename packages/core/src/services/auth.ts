import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getConfig } from "../config";
import { one, type Queryable } from "../db";
import { AppError } from "../errors";
import { DEFAULT_UI_LOCALE, isUiLocale, normalizeUiLocale, type UiLocale } from "../i18n/locale";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32, SCRYPT);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, saltB64, hashB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length, SCRYPT);
  return timingSafeEqual(expected, actual);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export interface Account {
  id: string;
  email: string;
  ui_locale: string;
  audience: "unknown" | "adult" | "minor";
}

function normalizeEmail(email: string): string {
  const e = String(email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 200) throw new AppError("invalid_input", "Escribe un correo válido.");
  return e;
}

export async function register(q: Queryable, emailIn: string, password: string, uiLocale?: string | null): Promise<Account> {
  const email = normalizeEmail(emailIn);
  if (typeof password !== "string" || password.length < 8 || password.length > 200) {
    throw new AppError("invalid_input", "La contraseña debe tener al menos 8 caracteres.");
  }
  const hash = await hashPassword(password);
  const sql =
    "insert into accounts(email, password_hash, ui_locale) values ($1, $2, $3) on conflict (email) do nothing returning id, email, ui_locale, audience";
  const locale = normalizeUiLocale(uiLocale) ?? DEFAULT_UI_LOCALE;
  let row: Account | undefined;
  try {
    row = await one<Account>(q, sql, [email, hash, locale]);
  } catch (err) {
    // Base sin la migración 0006 (solo admite es y pt-BR): registrar en español en vez de fallar.
    if ((err as { code?: string }).code !== "23514" || locale === DEFAULT_UI_LOCALE) throw err;
    row = await one<Account>(q, sql, [email, hash, DEFAULT_UI_LOCALE]);
  }
  if (!row) throw new AppError("conflict", "Ya existe una cuenta con ese correo.");
  return row;
}

export async function login(q: Queryable, emailIn: string, password: string): Promise<{ account: Account; token: string; expiresAt: Date }> {
  const email = normalizeEmail(emailIn);
  const row = await one<Account & { password_hash: string }>(
    q,
    "select id, email, ui_locale, audience, password_hash from accounts where email = $1 and deleted_at is null",
    [email],
  );
  // Siempre se calcula un hash para no revelar si el correo existe.
  const ok = row ? await verifyPassword(String(password ?? ""), row.password_hash) : (await hashPassword("x"), false);
  if (!row || !ok) throw new AppError("unauthorized", "Correo o contraseña incorrectos.");
  const { token, expiresAt } = await createSession(q, row.id);
  const { password_hash: _ph, ...account } = row;
  return { account, token, expiresAt };
}

export async function createSession(q: Queryable, accountId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + getConfig().SESSION_DAYS * 86_400_000);
  await q.query("insert into sessions(token_hash, account_id, expires_at) values ($1, $2, $3)", [sha256(token), accountId, expiresAt]);
  return { token, expiresAt };
}

export async function accountFromSession(q: Queryable, token: string | undefined | null): Promise<Account | null> {
  if (!token || token.length > 100) return null;
  const row = await one<Account>(
    q,
    `select a.id, a.email, a.ui_locale, a.audience from sessions s join accounts a on a.id = s.account_id
      where s.token_hash = $1 and s.expires_at > now() and a.deleted_at is null`,
    [sha256(token)],
  );
  return row ?? null;
}

export async function logout(q: Queryable, token: string | undefined | null): Promise<void> {
  if (!token) return;
  await q.query("delete from sessions where token_hash = $1", [sha256(token)]);
}

/** Idioma de la interfaz (Ajustes → Idioma). También decide el idioma de respuestas, sugerencias y actividades. */
export async function setUiLocale(q: Queryable, accountId: string, locale: unknown): Promise<UiLocale> {
  if (!isUiLocale(locale)) throw new AppError("invalid_input", "Idioma no disponible.");
  await q.query("update accounts set ui_locale = $2 where id = $1 and deleted_at is null", [accountId, locale]);
  return locale;
}
