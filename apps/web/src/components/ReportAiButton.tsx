"use client";
import { useId, useState } from "react";
import type { AiReportReason } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { useT } from "@/i18n";
import { Icon } from "./Icon";
import { Notice, Sheet } from "./ui";

const REASONS: AiReportReason[] = ["offensive", "dangerous", "sexual", "incorrect", "spoiler", "other"];

/**
 * Reportar una respuesta generada por IA (política de Google Play sobre contenido generado por IA).
 * Abre una hoja con el motivo y una nota opcional; tras enviarlo, el botón queda como «Reportada».
 */
export function ReportAiButton({ target, id, reported = false }: { target: "chat_message" | "activity"; id: string; reported?: boolean }) {
  const t = useT();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(reported);
  const [reason, setReason] = useState<AiReportReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await api("/ai/reports", { body: { target, id, reason, note: note.trim() || undefined } });
      setDone(true);
      setOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn-link small with-icon"
        onClick={() => setOpen(true)}
        aria-label={done ? t("report.reportedLabel") : t(target === "activity" ? "report.activityLabel" : "report.label")}
      >
        <Icon name="flag" size={18} />
        {done ? t("report.reported") : t("report.button")}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} labelledBy={titleId}>
        <form className="stack" onSubmit={send}>
          <h2 id={titleId} style={{ margin: 0 }}>
            {t(target === "activity" ? "report.activityTitle" : "report.title")}
          </h2>
          <p className="small" style={{ margin: 0 }}>
            {t("report.intro")}
          </p>
          <fieldset className="report-reasons">
            <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t("report.reason")}</legend>
            {REASONS.map((r) => (
              <label key={r} className="checkbox">
                <input type="radio" name={`reason-${id}`} checked={reason === r} onChange={() => setReason(r)} required />
                <span>{t(`report.reason.${r}` as const)}</span>
              </label>
            ))}
          </fieldset>
          <label className="field">
            {t("report.note")}
            <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <p className="small muted" style={{ margin: 0 }}>
            {t("report.privacy")}
          </p>
          {error ? <Notice kind="error">{error}</Notice> : null}
          <div className="row">
            <button className="btn btn-primary" disabled={busy || !reason}>
              {t("report.send")}
            </button>
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              {t("report.cancel")}
            </button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
