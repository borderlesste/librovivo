"use client";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useT } from "@/i18n";
import { Notice } from "@/components/ui";

export default function AccessPage() {
  const t = useT();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(mode === "login" ? "/auth/login" : "/auth/register", { body: { email, password, adult } });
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
          <div className="tabs" role="tablist" aria-label="Acceso">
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
              <label className="checkbox">
                <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
                <span>
                  {t("auth.adult")} <span className="small muted">{t("auth.adultHint")}</span>
                </span>
              </label>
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
      </main>
    </>
  );
}
