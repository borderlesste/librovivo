import type { Metadata } from "next";
import { getConfig } from "@libro-vivo/core";
import { LegalHeader, legalAlternates } from "@/components/LegalHeader";
import { formatLongDate, translate, type Locale } from "@/i18n/messages";
import { requestLocale, requestOrigin } from "@/server/locale";
import { PolicyEn } from "./policy/en";
import { PolicyEs } from "./policy/es";
import { PolicyFr } from "./policy/fr";
import { PolicyPtBR } from "./policy/pt-BR";
import type { PolicyProps } from "./policy/types";

export const dynamic = "force-dynamic";

const POLICIES: Record<Locale, (p: PolicyProps) => React.ReactNode> = { es: PolicyEs, en: PolicyEn, fr: PolicyFr, "pt-BR": PolicyPtBR };

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  return {
    title: translate(locale, "priv.metaTitle"),
    description: translate(locale, "priv.metaDescription"),
    alternates: legalAlternates(await requestOrigin(), "/privacidad", locale),
  };
}

/**
 * Política de privacidad pública (requisito de Google Play). Debe verse sin iniciar sesión, en una URL estable
 * que se declara en Play Console. Idioma: ?lang=es|en|fr|pt-BR, o el del navegador (español por defecto).
 * Si cambia lo que trata la app (SDK, proveedores, finalidades), actualiza los cuatro textos de policy/ y PRIVACY_POLICY_DATE.
 */
export default async function PrivacyPage() {
  const locale = await requestLocale();
  const cfg = getConfig();
  const contact = cfg.PRIVACY_CONTACT_EMAIL.trim();
  const contactLink = contact ? <a href={`mailto:${contact}`}>{contact}</a> : <strong>{translate(locale, "legal.contactPending")}</strong>;
  const Policy = POLICIES[locale];
  return (
    <>
      <LegalHeader locale={locale} path="/privacidad" />
      <main id="contenido" className="page legal">
        <Policy contactLink={contactLink} date={formatLongDate(cfg.PRIVACY_POLICY_DATE, locale)} />
      </main>
    </>
  );
}
