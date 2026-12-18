"use client";
import { createContext, useCallback, useContext } from "react";
import { formatDate, formatLongDate, serverText, translate, type Locale, type MessageKey } from "./messages";

export { formatDate, formatLongDate, translate, type Locale, type MessageKey };

const LocaleContext = createContext<Locale>("es");

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useT() {
  const locale = useContext(LocaleContext);
  return useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
}

export function useLocale() {
  return useContext(LocaleContext);
}

/** Texto del servidor (solo en español) con alternativa traducida. */
export function useServerText() {
  const locale = useContext(LocaleContext);
  return useCallback((message: string | null | undefined, fallback: MessageKey) => serverText(locale, message, fallback), [locale]);
}

export { Rich } from "./Rich";
