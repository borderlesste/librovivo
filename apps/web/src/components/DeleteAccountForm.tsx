"use client";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { Notice } from "@/components/ui";
import { useT } from "@/i18n";

/**
 * Formulario de eliminación de cuenta.
 * - mode "web": página pública, pide correo y contraseña (sin sesión).
 * - mode "app": dentro de Ajustes, la sesión identifica la cuenta y se pide solo la contraseña.
 */
export function DeleteAccountForm({ mode = "web", onCancel }: { mode?: "web" | "app"; onCancel?: () => void }) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!confirm) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "app") await api("/account", { method: "DELETE", body: { password, confirm: true } });
      else await api("/account/delete-request", { body: { email, password, confirm: true } });
      setDone(true);
      setPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.errorRetry"));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="stack">
        <Notice kind="info">
          {t("delForm.done")}
        </Notice>
        <a className="btn btn-block" href="/acceso">
          {t("delForm.goHome")}
        </a>
      </div>
    );
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="del-form-title">
      <h2 id="del-form-title" style={{ marginTop: 0 }}>
        {mode === "app" ? t("delForm.titleApp") : t("delForm.titleWeb")}
      </h2>
      {mode === "web" ? (
        <label className="field">
          {t("delForm.email")}
          <input type="email" autoComplete="email" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
      ) : null}
      <label className="field">
        {mode === "app" ? t("delForm.passwordApp") : t("delForm.password")}
        <input type="password" autoComplete="current-password" required maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
        <span>{t("delForm.confirm")}</span>
      </label>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <div className="row">
        <button className="btn btn-danger" disabled={busy || !confirm || !password || (mode === "web" && !email)}>
          {busy ? t("delForm.deleting") : t("delForm.submit")}
        </button>
        {onCancel ? (
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            {t("common.cancel")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
