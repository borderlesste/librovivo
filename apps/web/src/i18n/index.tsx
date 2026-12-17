"use client";
import { createContext, useCallback, useContext } from "react";
import { es, type MessageKey } from "./es";
import { ptBR } from "./pt-BR";

export type Locale = "es" | "pt-BR";
const LocaleContext = createContext<Locale>("es");

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const raw = (locale === "pt-BR" ? ptBR[key] : undefined) ?? es[key] ?? key;
  return vars ? raw.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? "")) : raw;
}

export function useT() {
  const locale = useContext(LocaleContext);
  return useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(iso));
}
