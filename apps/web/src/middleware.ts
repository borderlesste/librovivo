import { NextResponse, type NextRequest } from "next/server";
import { normalizeUiLocale, UI_LOCALE_COOKIE, UI_LOCALE_PARAM } from "@libro-vivo/core/client";

/** Cabecera interna con el idioma pedido en la URL (?lang=en) para el render de esta misma petición. */
const LOCALE_HEADER = "x-lv-lang";

/**
 * ?lang=es|en|fr|pt-BR fija el idioma: se usa en esta página y se guarda en una cookie para las siguientes.
 * Así se pueden enlazar /privacidad?lang=en y /eliminar-cuenta?lang=fr (Play Console, ficha de cada idioma).
 */
export function middleware(req: NextRequest) {
  const requested = normalizeUiLocale(req.nextUrl.searchParams.get(UI_LOCALE_PARAM));
  const headers = new Headers(req.headers);
  headers.delete(LOCALE_HEADER);
  if (!requested) return NextResponse.next({ request: { headers } });
  headers.set(LOCALE_HEADER, requested);
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set(UI_LOCALE_COOKIE, requested, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return res;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|icon.svg|logo.svg).*)"],
};
