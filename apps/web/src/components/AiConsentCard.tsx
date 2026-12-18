"use client";
import { useEffect, useState } from "react";
import type { ConsentDto } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { Notice } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { Rich, useLocale, useT } from "@/i18n";

const POINTS = ["consent.p1", "consent.p2", "consent.p3", "consent.p4", "consent.p5"] as const;

/**
 * Aviso y consentimiento explícito antes de usar la IA con libros propios (sección 8 revisada).
 * Nada de los libros del usuario se envía a FreeAI hasta que acepta.
 */
export function AiConsentCard({ onAccepted, compact = false }: { onAccepted: () => void; compact?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [info, setInfo] = useState<ConsentDto | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [age, setAge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ConsentDto>("/ai/consent").then(setInfo).catch(() => setError(t("consent.loadError")));
  }, [t]);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api("/ai/consent", { method: "PUT", body: { accepted, ageConfirmed: age } });
      onAccepted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("consent.saveError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack" aria-labelledby="ai-consent-title" style={{ gap: 10 }}>
      <h2 id="ai-consent-title" className="with-icon" style={{ fontSize: compact ? "1.15rem" : "1.35rem" }}>
        <Icon name="spark" size={compact ? 20 : 22} />
        {t("consent.title")}
      </h2>
      <ul style={{ margin: 0, paddingLeft: 20 }} className="small">
        {/* Mismo aviso que AI_CONSENT_POINTS del servidor, en el idioma de la interfaz. */}
        {POINTS.map((k) => (
          <li key={k} style={{ marginBottom: 4 }}>
            {t(k)}
          </li>
        ))}
      </ul>
      <label className="checkbox">
        <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
        <span>{t("consent.accept")}</span>
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} />
        <span>{t("consent.age")}</span>
      </label>
      {error ? <Notice kind="error">{error}</Notice> : null}
      <button className="btn btn-primary" onClick={accept} disabled={busy || !accepted || !age || !info}>
        {t("consent.continue")}
      </button>
      <span className="small muted">
        <Rich text={t("consent.footer")} vars={{ link: <a href={`/privacidad?lang=${locale}`}>{t("consent.privacyLink")}</a> }} />
      </span>
    </section>
  );
}
