/**
 * Diccionarios y traducción, sin React: sirve en el servidor (layout, páginas legales) y en el cliente.
 */
import type { UiLocale } from "@libro-vivo/core/client";
import { en } from "./en";
import { es, type MessageKey } from "./es";
import { fr } from "./fr";
import { ptBR } from "./pt-BR";

export type Locale = UiLocale;
export type { MessageKey };

export const MESSAGES: Record<Locale, Record<MessageKey, string>> = { es, en, fr, "pt-BR": ptBR };

export function hasMessage(key: string): key is MessageKey {
  return Object.prototype.hasOwnProperty.call(es, key);
}

/** Sin vars devuelve el texto tal cual (con sus {marcadores}), para <Rich>. */
export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const raw = MESSAGES[locale]?.[key] ?? es[key] ?? key;
  return vars ? raw.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? "")) : raw;
}

export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(iso));
}

export function formatLongDate(iso: string, locale: Locale): string {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(d);
}

/** Mensaje de error para el lector: en español se conserva el del servidor (más preciso); en otros idiomas, el del código. */
export function localizedError(locale: Locale, code: string | undefined, serverMessage: string | undefined): string {
  if (locale === "es" && serverMessage) return serverMessage;
  const key = `err.${code ?? "internal"}`;
  if (code === "offline") return translate(locale, "common.offline");
  return hasMessage(key) ? translate(locale, key) : (locale === "es" && serverMessage) || translate(locale, "common.errorRetry");
}

/** Texto que viene del servidor solo en español: en otros idiomas se usa una alternativa traducida. */
export function serverText(locale: Locale, message: string | null | undefined, fallback: MessageKey): string {
  return locale === "es" && message ? message : translate(locale, fallback);
}
