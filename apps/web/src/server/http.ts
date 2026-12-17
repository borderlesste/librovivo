import "server-only";
import { cookies } from "next/headers";
import { AppError, auth, getDb, type Account } from "@libro-vivo/core";

export const SESSION_COOKIE = "lv_session";

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function currentAccount(): Promise<Account | null> {
  return auth.accountFromSession(getDb(), await sessionToken());
}

export async function requireAccount(): Promise<Account> {
  const acc = await currentAccount();
  if (!acc) throw new AppError("unauthorized", "Inicia sesión para continuar.");
  return acc;
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof AppError) {
    // El detalle del proveedor de IA queda en la consola del servidor; al lector solo llega el mensaje genérico.
    const { providerMessage, providerStatus, ...details } = (err.details ?? {}) as Record<string, unknown>;
    if (providerStatus) console.error(`[api] proveedor de IA respondió ${providerStatus}${providerMessage ? `: ${providerMessage}` : ""}`);
    return json({ error: { code: err.code, message: err.message, details: Object.keys(details).length ? details : null } }, err.status);
  }
  // Nunca se devuelve ni se registra contenido del usuario.
  console.error("[api] error no controlado:", (err as Error)?.name, (err as any)?.code ?? "");
  return json({ error: { code: "internal", message: "Algo salió mal. Inténtalo de nuevo." } }, 500);
}

/** Límite de frecuencia en memoria por cuenta y operación costosa (además de los cupos mensuales). */
const buckets = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs = 60_000) {
  const now = Date.now();
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) throw new AppError("rate_limited", "Demasiadas solicitudes seguidas. Espera un momento.");
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 10_000) buckets.clear();
}
