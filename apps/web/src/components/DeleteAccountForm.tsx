"use client";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { Notice } from "@/components/ui";

/**
 * Formulario de eliminación de cuenta.
 * - mode "web": página pública, pide correo y contraseña (sin sesión).
 * - mode "app": dentro de Ajustes, la sesión identifica la cuenta y se pide solo la contraseña.
 */
export function DeleteAccountForm({ mode = "web", onCancel }: { mode?: "web" | "app"; onCancel?: () => void }) {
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
      setError(err instanceof ApiError ? err.message : "Algo salió mal. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="stack">
        <Notice kind="info">
          Tu cuenta quedó eliminada. Los libros y demás datos se están borrando y desaparecerán en unos minutos. Gracias por haber usado Libro Vivo.
        </Notice>
        <a className="btn btn-block" href="/acceso">
          Ir al inicio
        </a>
      </div>
    );
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="del-form-title">
      <h2 id="del-form-title" style={{ marginTop: 0 }}>
        {mode === "app" ? "Eliminar cuenta" : "Eliminar mi cuenta"}
      </h2>
      {mode === "web" ? (
        <label className="field">
          Correo de la cuenta
          <input type="email" autoComplete="email" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
      ) : null}
      <label className="field">
        {mode === "app" ? "Escribe tu contraseña para confirmar" : "Contraseña"}
        <input type="password" autoComplete="current-password" required maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
        <span>Entiendo que se borrarán mi cuenta, mis libros y todo mi progreso, y que no se puede deshacer.</span>
      </label>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <div className="row">
        <button className="btn btn-danger" disabled={busy || !confirm || !password || (mode === "web" && !email)}>
          {busy ? "Eliminando…" : "Eliminar cuenta definitivamente"}
        </button>
        {onCancel ? (
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}
