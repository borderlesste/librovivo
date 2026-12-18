import Link from "next/link";
import { UI_LOCALE_NAMES, UI_LOCALES } from "@libro-vivo/core/client";
import { translate, type Locale } from "@/i18n/messages";

/** Cabecera de las páginas públicas (privacidad, eliminar cuenta): se ven sin iniciar sesión, con selector de idioma. */
export function LegalHeader({ locale, path }: { locale: Locale; path: "/privacidad" | "/eliminar-cuenta" }) {
  return (
    <>
      <header className="app-header">
        <Link href="/" className="brand" style={{ whiteSpace: "nowrap" }}>
          <img src="/logo.svg" alt="" width={28} height={28} />
          LIBRO VIVO
        </Link>
        <span className="spacer" />
        <Link href={`/privacidad?lang=${locale}`} className="header-link small" style={{ whiteSpace: "nowrap" }}>
          {translate(locale, "legal.privacy")}
        </Link>
        <Link href={`/eliminar-cuenta?lang=${locale}`} className="header-link small" style={{ whiteSpace: "nowrap" }}>
          {translate(locale, "legal.deleteAccount")}
        </Link>
      </header>
      <nav className="lang-switch small" aria-label={translate(locale, "lang.label")}>
        {UI_LOCALES.map((l) =>
          l === locale ? (
            <strong key={l} lang={l} aria-current="page">
              {UI_LOCALE_NAMES[l]}
            </strong>
          ) : (
            <a key={l} href={`${path}?lang=${l}`} lang={l} hrefLang={l}>
              {UI_LOCALE_NAMES[l]}
            </a>
          ),
        )}
      </nav>
    </>
  );
}

/** Enlaces alternativos por idioma para buscadores (hreflang). */
export function legalAlternates(baseUrl: string, path: string, locale: Locale) {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    canonical: `${base}${path}?lang=${locale}`,
    languages: Object.fromEntries([...UI_LOCALES.map((l) => [l, `${base}${path}?lang=${l}`]), ["x-default", `${base}${path}`]]),
  };
}
