"use client";
import { useState } from "react";
import { UI_LOCALE_NAMES, UI_LOCALES } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { useLocale, useT } from "@/i18n";
import { Notice } from "@/components/ui";

export default function AccessPage() {
  const t = useT();
  const locale = useLocale();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [age, setAge] = useState<"adult" | "minor" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(mode === "login" ? "/auth/login" : "/auth/register", { body: mode === "login" ? { email, password } : { email, password, age, locale } });
      window.location.href = "/biblioteca";
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
      setBusy(false);
    }
  }

  return (
    <>
      <div className="auth-hero">
        <img src="/logo.svg" alt="" width={72} height={72} style={{ borderRadius: 18 }} />
        <h1 style={{ marginTop: 12 }}>{t("app.name")}</h1>
        <p>{t("app.tagline")}</p>
      </div>
      <main id="contenido" className="page narrow">
        <div className="card stack">
          <div className="tabs" role="tablist" aria-label={t("auth.tabs")}>
            <button type="button" role="tab" className="chip" aria-selected={mode === "register"} aria-pressed={mode === "register"} onClick={() => setMode("register")}>
              {t("auth.register")}
            </button>
            <button type="button" role="tab" className="chip" aria-selected={mode === "login"} aria-pressed={mode === "login"} onClick={() => setMode("login")}>
              {t("auth.login")}
            </button>
          </div>
          <form className="stack" onSubmit={submit}>
            <label className="field">
              {t("auth.email")}
              <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              {t("auth.password")}
              <input
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby="pw-hint"
              />
              <span id="pw-hint" className="small muted" style={{ fontWeight: 400 }}>
                {t("auth.passwordHint")}
              </span>
            </label>
            {mode === "register" ? (
              <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 6 }} aria-describedby="age-hint">
                <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t("auth.age")}</legend>
                <label className="checkbox">
                  <input type="radio" name="age" required checked={age === "adult"} onChange={() => setAge("adult")} />
                  <span>{t("auth.ageAdult")}</span>
                </label>
                <label className="checkbox">
                  <input type="radio" name="age" required checked={age === "minor"} onChange={() => setAge("minor")} />
                  <span>{t("auth.ageMinor")}</span>
                </label>
                <span id="age-hint" className="small muted">
                  {t("auth.ageHint")}
                </span>
              </fieldset>
            ) : null}
            {error ? <Notice kind="error">{error}</Notice> : null}
            <button className="btn btn-primary btn-block" disabled={busy}>
              {mode === "login" ? t("auth.submitLogin") : t("auth.submitRegister")}
            </button>
            <p className="small muted" style={{ margin: 0 }}>
              {t("auth.free")}
            </p>
          </form>
        </div>
        <p className="legal-links small" style={{ marginTop: 16 }}>
          <a href={`/privacidad?lang=${locale}`}>{t("auth.privacy")}</a>
          <a href={`/eliminar-cuenta?lang=${locale}`}>{t("auth.deleteAccount")}</a>
        </p>
        <nav className="legal-links small" aria-label={t("lang.label")} style={{ marginTop: 8 }}>
          {UI_LOCALES.map((l) =>
            l === locale ? (
              <strong key={l} lang={l} aria-current="page">
                {UI_LOCALE_NAMES[l]}
              </strong>
            ) : (
              <a key={l} href={`/acceso?lang=${l}`} lang={l} hrefLang={l}>
                {UI_LOCALE_NAMES[l]}
              </a>
            ),
          )}
        </nav>
      </main>
    </>
  );
}
