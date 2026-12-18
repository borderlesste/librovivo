"use client";
import { useEffect, useState } from "react";
import type { ConsentDto } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { Notice } from "@/components/ui";
import { Icon } from "@/components/Icon";

/**
 * Aviso y consentimiento explícito antes de usar la IA con libros propios (sección 8 revisada).
 * Nada de los libros del usuario se envía a FreeAI hasta que acepta.
 */
export function AiConsentCard({ onAccepted, compact = false }: { onAccepted: () => void; compact?: boolean }) {
  const [info, setInfo] = useState<ConsentDto | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [age, setAge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ConsentDto>("/ai/consent").then(setInfo).catch(() => setError("No se pudo cargar el aviso."));
  }, []);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api("/ai/consent", { method: "PUT", body: { accepted, ageConfirmed: age } });
      onAccepted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar tu consentimiento.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" aria-labelledby="ai-consent-title" style={{ gap: 10 }}>
      <h2 id="ai-consent-title" className="with-icon" style={{ fontSize: compact ? "1.15rem" : "1.35rem" }}>
        <Icon name="spark" size={compact ? 20 : 22} />
        Usar la IA con tus libros
      </h2>
      <ul style={{ margin: 0, paddingLeft: 20 }} className="small">
        {(info?.points ?? []).map((p) => (
          <li key={p} style={{ marginBottom: 4 }}>
            {p}
          </li>
        ))}
      </ul>
      <label className="checkbox">
        <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
        <span>Entiendo el aviso y acepto que se envíen fragmentos de mis libros a FreeAI.</span>
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} />
        <span>Tengo al menos 13 años.</span>
      </label>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <button className="btn btn-primary" onClick={accept} disabled={busy || !accepted || !age || !info}>
        Aceptar y continuar
      </button>
      <span className="small muted">
        Si no aceptas, puedes seguir leyendo sin IA. Puedes retirar el consentimiento en Ajustes. Más detalles en la <a href="/privacidad">política de privacidad</a>.
      </span>
    </section>
  );
}
