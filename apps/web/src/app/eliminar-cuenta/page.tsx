import type { Metadata } from "next";
import Link from "next/link";
import { getConfig } from "@libro-vivo/core";
import { LegalHeader, legalAlternates } from "@/components/LegalHeader";
import { DeleteAccountForm } from "@/components/DeleteAccountForm";
import { Rich } from "@/i18n/Rich";
import { translate } from "@/i18n/messages";
import { requestLocale, requestOrigin } from "@/server/locale";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  return {
    title: translate(locale, "del.metaTitle"),
    description: translate(locale, "del.metaDescription"),
    alternates: legalAlternates(await requestOrigin(), "/eliminar-cuenta", locale),
  };
}

/**
 * Página pública para pedir la eliminación de la cuenta sin la app (requisito de Google Play:
 * la URL se declara en Play Console, en «Seguridad de los datos → Eliminación de datos»).
 * Idioma: ?lang=es|en|fr|pt-BR, o el del navegador.
 */
export default async function DeleteAccountPage() {
  const locale = await requestLocale();
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  const contact = getConfig().PRIVACY_CONTACT_EMAIL.trim();
  const privacyLink = <Link href={`/privacidad?lang=${locale}`}>{t("del.privacyLink")}</Link>;
  return (
    <>
      <LegalHeader locale={locale} path="/eliminar-cuenta" />
      <main id="contenido" className="page narrow legal stack">
        <h1>{t("del.title")}</h1>
        <p>
          <Rich text={t("del.intro")} />
        </p>
        <section className="card stack" aria-labelledby="borra-title">
          <h2 id="borra-title" style={{ marginTop: 0 }}>
            {t("del.whatTitle")}
          </h2>
          <ul style={{ margin: 0 }}>
            <li>{t("del.what1")}</li>
            <li>{t("del.what2")}</li>
            <li>{t("del.what3")}</li>
          </ul>
          <p style={{ margin: 0 }}>{t("del.whatBody")}</p>
        </section>
        <DeleteAccountForm />
        <p className="small muted">
          {t("del.forgot")}{" "}
          {contact ? (
            <Rich
              text={t("del.forgotContact")}
              vars={{ email: <a href={`mailto:${contact}?subject=${encodeURIComponent(t("del.mailSubject"))}`}>{contact}</a> }}
            />
          ) : (
            t("del.forgotNoContact")
          )}{" "}
          <Rich text={t("del.more")} vars={{ link: privacyLink }} />
        </p>
      </main>
    </>
  );
}
