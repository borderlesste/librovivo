"use client";
import { useCallback, useEffect, useState } from "react";
import { UI_LOCALE_NAMES, UI_LOCALES, type AdDecision, type CategoryDto, type ConsentDto, type LibraryDto, type QuotaSummary, type Resource, type UiLocale } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatLongDate, useLocale, useT } from "@/i18n";
import { Header, Notice } from "@/components/ui";
import { AiConsentCard } from "@/components/AiConsentCard";
import { DeleteAccountForm } from "@/components/DeleteAccountForm";
import { adPrivacyOptionsRequired, isAndroidApp, showAdPrivacyOptions } from "@/lib/admob";

interface Me {
  account: { email: string; audience: "unknown" | "adult" | "minor" };
}

const RESOURCES: Resource[] = ["imports", "questions", "voice_questions", "translation_words", "activities"];

export default function SettingsPage() {
  const t = useT();
  const locale = useLocale();
  const [me, setMe] = useState<Me | null>(null);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [cats, setCats] = useState<CategoryDto[]>([]);
  const [newCat, setNewCat] = useState("");
  const [aiConsent, setAiConsent] = useState<ConsentDto | null>(null);
  // Dentro del cliente Android (Capacitor): aviso de Firebase Analytics y, donde Google lo exige,
  // acceso a las opciones de privacidad de anuncios (no permite quitar el anuncio).
  const [isAndroid, setIsAndroid] = useState(false);
  const [privacyOptions, setPrivacyOptions] = useState(false);
  const [adsMode, setAdsMode] = useState<AdDecision["mode"] | null>(null);
  useEffect(() => {
    setIsAndroid(isAndroidApp());
    void api<AdDecision>("/ads/decision")
      .then((d) => setAdsMode(d.mode))
      .catch(() => undefined);
    void adPrivacyOptionsRequired().then(setPrivacyOptions);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [m, lib, c] = await Promise.all([api<Me>("/auth/me"), api<LibraryDto>("/library"), api<ConsentDto>("/ai/consent")]);
      setAiConsent(c);
      setMe(m);
      setQuota(lib.quota);
      setCats(lib.categories.filter((c) => c.own));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }

  async function changeLocale(next: UiLocale) {
    if (next === locale) return;
    setError(null);
    try {
      await api("/account/locale", { method: "PUT", body: { locale: next } });
      // Recarga completa: el idioma lo decide el servidor (layout) y lo usan las respuestas de la IA.
      window.location.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }

  async function logout() {
    await api("/auth/logout", { method: "POST", body: {} });
    window.location.href = "/acceso";
  }

  return (
    <>
      <Header back="/biblioteca" />
      <main id="contenido" className="page stack">
        <h1>{t("settings.title")}</h1>
        {error ? <Notice kind="error">{error}</Notice> : null}

        <section className="card stack" aria-labelledby="acc-title">
          <h2 id="acc-title">{t("settings.account")}</h2>
          <span>{me?.account.email}</span>
          <button className="btn" onClick={logout}>
            {t("auth.logout")}
          </button>
        </section>

        <section id="idioma" className="card stack" aria-labelledby="lang-title">
          <h2 id="lang-title">{t("lang.label")}</h2>
          <p className="small muted" style={{ margin: 0 }}>
            {t("lang.settingsBody")}
          </p>
          <label className="sr-only" htmlFor="ui-locale">
            {t("lang.label")}
          </label>
          <select id="ui-locale" value={locale} onChange={(e) => void changeLocale(e.target.value as UiLocale)}>
            {UI_LOCALES.map((l) => (
              <option key={l} value={l} lang={l}>
                {UI_LOCALE_NAMES[l]}
              </option>
            ))}
          </select>
        </section>

        <section className="card stack" aria-labelledby="quota-title">
          <h2 id="quota-title">{t("settings.quota")}</h2>
          <p className="small muted" style={{ margin: 0 }}>
            {t("settings.quotaNote")}
          </p>
          {quota ? (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                {RESOURCES.map((r) => (
                  <tr key={r} style={{ borderTop: "1px solid var(--line)" }}>
                    <th scope="row" style={{ textAlign: "left", padding: "8px 0", fontWeight: 600 }}>
                      {t(`quota.${r}` as const)}
                    </th>
                    <td style={{ textAlign: "right" }}>
                      {quota.items[r].limit === null
                        ? t("quota.unlimited")
                        : t("quota.available", { r: quota.items[r].remaining ?? 0, l: quota.items[r].limit! })}
                    </td>
                  </tr>
                ))}
                <tr style={{ borderTop: "1px solid var(--line)" }}>
                  <th scope="row" style={{ textAlign: "left", padding: "8px 0", fontWeight: 600 }}>
                    {t("quota.activeBooks")}
                  </th>
                  <td style={{ textAlign: "right" }}>
                    {t("settings.activeBooksValue", { u: quota.activeBooks.used, l: quota.activeBooks.limit })}
                  </td>
                </tr>
              </tbody>
            </table>
          ) : null}
          {quota ? <span className="small muted">{t("settings.resets", { d: formatDate(quota.resetAt, locale) })}</span> : null}
        </section>

        <section className="card stack" aria-labelledby="cat-title">
          <h2 id="cat-title">{t("settings.categories")}</h2>
          {cats.length === 0 ? <span className="small muted">{t("settings.noCategories")}</span> : null}
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }} className="stack">
            {cats.map((c) => (
              <li key={c.id} className="row" style={{ justifyContent: "space-between" }}>
                <span>{c.name}</span>
                <span className="row">
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      const name = window.prompt(t("settings.rename"), c.name);
                      if (name && name.trim() !== c.name) void run(() => api(`/categories/${c.id}`, { method: "PATCH", body: { name } }));
                    }}
                  >
                    {t("settings.rename")}
                  </button>
                  <button
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                      if (window.confirm(t("settings.deleteCategoryConfirm"))) void run(() => api(`/categories/${c.id}`, { method: "DELETE" }));
                    }}
                  >
                    {t("settings.delete")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => api("/categories", { body: { name: newCat } })).then(() => setNewCat(""));
            }}
          >
            <input type="text" maxLength={40} placeholder={t("settings.newCategory")} aria-label={t("settings.newCategory")} value={newCat} onChange={(e) => setNewCat(e.target.value)} style={{ flex: 1 }} />
            <button className="btn btn-sm" disabled={newCat.trim().length < 2}>
              {t("settings.create")}
            </button>
          </form>
        </section>

        {aiConsent?.required ? (
          aiConsent.given ? (
            <section id="ia" className="card stack" aria-labelledby="ia-title">
              <h2 id="ia-title">{t("settings.aiTitle")}</h2>
              <p style={{ margin: 0 }}>
                {t(aiConsent.routing === "auto" ? "settings.aiActiveAuto" : "settings.aiActive", { d: formatLongDate(aiConsent.givenAt!, locale) })}
              </p>
              <button
                className="btn btn-danger"
                onClick={() => {
                  if (window.confirm(t("settings.aiRevokeConfirm"))) {
                    void run(() => api("/ai/consent", { method: "DELETE" }));
                  }
                }}
              >
                {t("settings.aiRevoke")}
              </button>
            </section>
          ) : (
            <div id="ia">
              <AiConsentCard onAccepted={() => void load()} />
            </div>
          )
        ) : null}

        <section id="anuncios" className="card stack" aria-labelledby="ads-title">
          <h2 id="ads-title">{t("settings.ads")}</h2>
          <p style={{ margin: 0 }}>{t("settings.adsBody")}</p>
          <p className="small" style={{ margin: 0 }}>
            {t("settings.adsNever")}
          </p>
          {privacyOptions ? (
            <button className="btn btn-sm" onClick={() => void showAdPrivacyOptions().catch(() => undefined)}>
              {t("settings.adPrivacyOptions")}
            </button>
          ) : null}
          {isAndroid ? (
            <p className="small" style={{ margin: 0 }}>
              {t("settings.analyticsAndroid")}
            </p>
          ) : null}
          {me?.account.audience === "adult" ? (
            <p className="small muted" style={{ margin: 0 }}>
              {t("settings.ageAdult")}
            </p>
          ) : me?.account.audience === "minor" ? (
            <div className="stack" style={{ gap: 8 }}>
              <p className="small muted" style={{ margin: 0 }}>
                {t("settings.ageMinor")}
              </p>
              <button
                className="btn btn-sm"
                onClick={() => {
                  if (window.confirm(t("settings.ageConfirm"))) void run(() => api("/account/age", { method: "PUT", body: { audience: "adult" } }));
                }}
              >
                {t("settings.ageNowAdult")}
              </button>
            </div>
          ) : me ? (
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
              <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t("auth.age")}</legend>
              <div className="row">
                <button className="btn btn-sm" onClick={() => void run(() => api("/account/age", { method: "PUT", body: { audience: "adult" } }))}>
                  {t("auth.ageAdult")}
                </button>
                <button className="btn btn-sm" onClick={() => void run(() => api("/account/age", { method: "PUT", body: { audience: "minor" } }))}>
                  {t("auth.ageMinor")}
                </button>
              </div>
              <span className="small muted">{t("auth.ageHint")}</span>
            </fieldset>
          ) : null}
          {adsMode === "mock" ? (
            <p className="small muted" style={{ margin: 0 }}>
              {t("settings.adsMock")}
            </p>
          ) : adsMode === "test" ? (
            <p className="small muted" style={{ margin: 0 }}>
              {t("settings.adsTest")}
            </p>
          ) : null}
        </section>

        <section id="privacidad" className="card stack" aria-labelledby="priv-title">
          <h2 id="priv-title">{t("settings.privacy")}</h2>
          <p style={{ margin: 0 }}>{t("settings.privacyBody")}</p>
          <a className="btn btn-sm" href={`/privacidad?lang=${locale}`}>
            {t("settings.privacyPolicy")}
          </a>
        </section>

        <section id="eliminar-cuenta" className="card stack" aria-labelledby="del-title">
          <h2 id="del-title">{t("settings.deleteAccount")}</h2>
          <p style={{ margin: 0 }}>{t("settings.deleteAccountBody")}</p>
          {deleting ? (
            <DeleteAccountForm mode="app" onCancel={() => setDeleting(false)} />
          ) : (
            <button className="btn btn-danger" onClick={() => setDeleting(true)}>
              {t("settings.deleteAccount")}
            </button>
          )}
        </section>
      </main>
    </>
  );
}
