/**
 * Idiomas de la interfaz de Libro Vivo y cómo se elige el de cada visita.
 * Puro y sin dependencias: lo usan el servidor (layout, API) y las pruebas.
 */
export const UI_LOCALES = ["es", "en", "fr", "pt-BR"] as const;
export type UiLocale = (typeof UI_LOCALES)[number];
export const DEFAULT_UI_LOCALE: UiLocale = "es";
/** Cookie con el idioma elegido (por ?lang= o en Ajustes). */
export const UI_LOCALE_COOKIE = "lv_lang";
/** Parámetro de URL para fijar el idioma: /privacidad?lang=en */
export const UI_LOCALE_PARAM = "lang";

/** Nombre de cada idioma en su propio idioma, para el selector. */
export const UI_LOCALE_NAMES: Record<UiLocale, string> = {
  es: "Español",
  en: "English",
  fr: "Français",
  "pt-BR": "Português (Brasil)",
};

/** «en-US» → «en», «pt» o «pt-PT» → «pt-BR», «fr-CA» → «fr»; null si no es un idioma de la interfaz. */
export function normalizeUiLocale(tag: string | null | undefined): UiLocale | null {
  const t = String(tag ?? "").trim().toLowerCase().replace("_", "-");
  if (!t) return null;
  const base = t.split("-")[0];
  if (base === "es") return "es";
  if (base === "en") return "en";
  if (base === "fr") return "fr";
  if (base === "pt") return "pt-BR";
  return null;
}

export function isUiLocale(v: unknown): v is UiLocale {
  return typeof v === "string" && (UI_LOCALES as readonly string[]).includes(v);
}

/** Primer idioma admitido de una cabecera Accept-Language, respetando los pesos q. */
export function negotiateUiLocale(acceptLanguage: string | null | undefined): UiLocale | null {
  if (!acceptLanguage) return null;
  const ranked = acceptLanguage
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const weight = q ? Number.parseFloat(q.slice(2)) : 1;
      return { tag: tag!.trim(), weight: Number.isFinite(weight) ? weight : 0, i };
    })
    .filter((x) => x.tag && x.tag !== "*" && x.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.i - b.i);
  for (const r of ranked) {
    const loc = normalizeUiLocale(r.tag);
    if (loc) return loc;
  }
  return null;
}

/**
 * Orden: ?lang= de la URL › idioma guardado en la cuenta › cookie › idioma del navegador o del teléfono › español.
 * La cuenta guarda el idioma elegido al registrarse o en Ajustes.
 */
export function resolveUiLocale(input: {
  query?: string | null;
  account?: string | null;
  cookie?: string | null;
  acceptLanguage?: string | null;
}): UiLocale {
  return (
    normalizeUiLocale(input.query) ??
    normalizeUiLocale(input.account) ??
    normalizeUiLocale(input.cookie) ??
    negotiateUiLocale(input.acceptLanguage) ??
    DEFAULT_UI_LOCALE
  );
}
