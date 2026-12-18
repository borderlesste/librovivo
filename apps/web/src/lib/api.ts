"use client";

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details: any = null,
  ) {
    super(message);
  }
}

/** Cliente de la API propia. Añade la cabecera anti-CSRF en toda operación que modifica datos. */
export async function api<T = any>(path: string, init: { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal } = {}): Promise<T> {
  const method = init.method ?? (init.body !== undefined || init.form ? "POST" : "GET");
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["x-libro-vivo"] = "1";
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body, signal: init.signal, credentials: "same-origin", cache: "no-store" });
  } catch (err: any) {
    if (err?.name === "AbortError") throw err;
    throw new ApiError("offline", "No hay conexión. Revisa tu red e inténtalo de nuevo.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/") && !path.startsWith("/account/")) {
      window.location.href = "/acceso";
    }
    throw new ApiError(data?.error?.code ?? "error", data?.error?.message ?? "Algo salió mal.", res.status, data?.error?.details);
  }
  return data as T;
}

/** Clave de idempotencia para reintentos (subidas, preguntas). */
export function newKey(): string {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}
