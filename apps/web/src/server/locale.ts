import "server-only";
import { cookies, headers } from "next/headers";
import { resolveUiLocale, UI_LOCALE_COOKIE, type Account, type UiLocale } from "@libro-vivo/core";
import { currentAccount } from "./http";

const LOCALE_HEADER = "x-lv-lang";

/** Idioma de esta petición: ?lang= › cuenta › cookie › Accept-Language › español. */
export async function requestLocale(account?: Account | null): Promise<UiLocale> {
  const h = await headers();
  const acc = account === undefined ? await currentAccount().catch(() => null) : account;
  return resolveUiLocale({
    query: h.get(LOCALE_HEADER),
    account: acc?.ui_locale,
    cookie: (await cookies()).get(UI_LOCALE_COOKIE)?.value,
    acceptLanguage: h.get("accept-language"),
  });
}

/** Origen público de la petición (para URL absolutas en metadatos), p. ej. https://web-gamma-mauve-36.vercel.app */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto.split(",")[0]!.trim()}://${host.split(",")[0]!.trim()}`;
}
