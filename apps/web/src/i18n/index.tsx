"use client";
import { createContext, useCallback, useContext } from "react";
import { formatDate, formatLongDate, hasMessage, serverText, translate, type Locale, type MessageKey } from "./messages";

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

/**
 * Nombre visible de una categoría: las del sistema (guardadas en español) se traducen por su clave;
 * las propias se muestran como las escribió la persona; sin categoría, el texto traducido.
 */
export function useCategoryName() {
  const locale = useContext(LocaleContext);
  return useCallback(
    (c: { name: string; systemKey?: string | null } | null | undefined) => {
      if (!c) return translate(locale, "lib.uncategorized");
      const key = c.systemKey ? `cat.${c.systemKey}` : "";
      return key && hasMessage(key) ? translate(locale, key) : c.name;
    },
    [locale],
  );
}

/** Texto del servidor (solo en español) con alternativa traducida. Con código de error, usa su traducción. */
export function useServerText() {
  const locale = useContext(LocaleContext);
  return useCallback(
    (message: string | null | undefined, fallback: MessageKey, code?: string | null) => {
      const key = code ? `err.${code}` : "";
      if (locale !== "es" && key && hasMessage(key)) return translate(locale, key);
      return serverText(locale, message, fallback);
    },
    [locale],
  );
}

export { Rich } from "./Rich";
