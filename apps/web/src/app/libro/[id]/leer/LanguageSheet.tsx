"use client";
import { useCallback, useEffect, useState } from "react";
import { LANG_NAMES, type BookDetailDto, type EstimateDto, type TranslationDto } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { formatDate, useLocale, useServerText, useT } from "@/i18n";
import { Notice, Sheet } from "@/components/ui";
import { AiConsentCard } from "@/components/AiConsentCard";
import { Icon } from "@/components/Icon";

const SOURCE_OPTIONS = ["es", "en", "pt-BR", "fr", "ht"];

export function LanguageSheet({
  open,
  onClose,
  book,
  chapterIdx,
  fontStep,
  fontSteps,
  onFont,
  onBookChanged,
  onShowTranslated,
  onTranslationProgress,
}: {
  open: boolean;
  onClose: () => void;
  book: BookDetailDto;
  chapterIdx: number;
  fontStep: number;
  fontSteps: number;
  onFont: (delta: number) => void;
  onBookChanged: () => Promise<void>;
  onShowTranslated: (lang: string) => Promise<void>;
  onTranslationProgress: (lang: string) => Promise<void>;
}) {
  const t = useT();
  const locale = useLocale();
  const st = useServerText();
  const [target, setTarget] = useState<string>("");
  const [estimate, setEstimate] = useState<EstimateDto | null>(null);
  const [tr, setTr] = useState<TranslationDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [glossary, setGlossary] = useState<Array<{ source: string; target: string }>>([]);
  const [gSource, setGSource] = useState("");
  const [gTarget, setGTarget] = useState("");

  useEffect(() => {
    if (!open) return;
    const def = book.viewLang && book.translationTargets.includes(book.viewLang) ? book.viewLang : (book.translationTargets.includes("es") ? "es" : book.translationTargets[0]) ?? "";
    setTarget((cur) => (cur && book.translationTargets.includes(cur) ? cur : def));
  }, [open, book]);

  const refresh = useCallback(async () => {
    if (!open || !target) {
      setEstimate(null);
      return;
    }
    try {
      const e = await api<EstimateDto>(`/books/${book.id}/translations/estimate?chapter=${chapterIdx}&lang=${encodeURIComponent(target)}`);
      setEstimate(e);
      if (e.existing) setTr(await api<TranslationDto>(`/translations/${e.existing.id}`));
      else setTr(null);
      setGlossary(await api(`/books/${book.id}/glossary?lang=${encodeURIComponent(target)}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }, [open, target, book.id, chapterIdx, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Seguimiento del trabajo en segundo plano (no cambia de vista automáticamente).
  useEffect(() => {
    if (!tr || !["queued", "running"].includes(tr.status)) return;
    const id = setInterval(async () => {
      const next = await api<TranslationDto>(`/translations/${tr.id}`).catch(() => null);
      if (next) {
        setTr(next);
        if (!["queued", "running"].includes(next.status)) await onTranslationProgress(next.targetLang);
      }
    }, 1500);
    return () => clearInterval(id);
  }, [tr, onTranslationProgress]);

  async function changeSource(lang: string) {
    setBusy(true);
    try {
      await api(`/books/${book.id}/language`, { method: "PATCH", body: { lang } });
      await onBookChanged();
    } finally {
      setBusy(false);
    }
  }

  async function translate(range?: { start: number; end: number }) {
    setBusy(true);
    setError(null);
    try {
      setTr(await api<TranslationDto>(`/books/${book.id}/translations`, { body: { chapterIdx, targetLang: target, range } }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!tr) return;
    await api(`/translations/${tr.id}`, { method: "DELETE" });
    await refresh();
  }

  async function addTerm(e: React.FormEvent) {
    e.preventDefault();
    await api(`/books/${book.id}/glossary`, { method: "PUT", body: { lang: target, source: gSource, target: gTarget } });
    setGSource("");
    setGTarget("");
    setGlossary(await api(`/books/${book.id}/glossary?lang=${encodeURIComponent(target)}`));
  }

  async function removeTerm(source: string) {
    await api(`/books/${book.id}/glossary`, { method: "DELETE", body: { lang: target, source } });
    setGlossary(await api(`/books/${book.id}/glossary?lang=${encodeURIComponent(target)}`));
  }

  const sourceMark = book.languageSource === "detected" ? t("tr.detected") : book.languageSource === "epub" ? t("tr.fromEpub") : book.languageSource === "user" ? t("tr.byUser") : "";
  const statusLabel = tr ? t(`tr.status.${tr.status}` as any) : null;
  const working = tr && ["queued", "running"].includes(tr.status);

  return (
    <Sheet open={open} onClose={onClose} labelledBy="lang-title">
      <h2 id="lang-title">Aa · {t("reader.lang")}</h2>
      <div className="row">
        <span>{t("reader.fontSize")}</span>
        <button className="btn btn-sm" onClick={() => onFont(-1)} disabled={fontStep === 0} aria-label={t("reader.fontSmaller")}>
          A−
        </button>
        <button className="btn btn-sm" onClick={() => onFont(1)} disabled={fontStep >= fontSteps - 1} aria-label={t("reader.fontBigger")}>
          A+
        </button>
      </div>
      <hr className="divider" style={{ margin: 0 }} />
      <label className="field">
        <span>
          {t("tr.source")} <span className="small muted">{sourceMark}</span>
        </span>
        <select value={book.language ?? ""} onChange={(e) => changeSource(e.target.value)} disabled={busy}>
          {!book.language ? <option value="">—</option> : null}
          {SOURCE_OPTIONS.map((l) => (
            <option key={l} value={l}>
              {LANG_NAMES[l] ?? l}
            </option>
          ))}
        </select>
      </label>
      {book.translationTargets.length === 0 ? (
        <Notice>{t("tr.unsupported")}</Notice>
      ) : (
        <>
          <label className="field">
            {t("tr.target")}
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {book.translationTargets.map((l) => (
                <option key={l} value={l}>
                  {LANG_NAMES[l] ?? l}
                </option>
              ))}
            </select>
          </label>
          {estimate && !estimate.aiAvailable && estimate.aiNeedsConsent ? <AiConsentCard compact onAccepted={() => void refresh()} /> : null}
          {estimate && !estimate.aiAvailable && !estimate.aiNeedsConsent ? <Notice>{st(estimate.aiMessage, "chat.unavailableGeneric")}</Notice> : null}
          {tr ? (
            <div className="card stack" style={{ gap: 8 }}>
              <div>
                {t("reader.chapterN", { n: chapterIdx + 1 })}: <span className={`badge ${tr.status === "error" ? "danger" : tr.status === "partial" ? "warn" : ""}`}>{statusLabel}</span>
                {tr.partial && tr.status !== "partial" ? <span className="badge warn"> {t("tr.status.partial")}</span> : null}
              </div>
              {tr.errorMessage ? <span className="small muted">{st(tr.errorMessage, "tr.errorGeneric")}</span> : null}
              <div className="row">
                {["available", "partial"].includes(tr.status) ? (
                  <button className="btn btn-primary btn-sm" onClick={() => onShowTranslated(target)}>
                    {t("tr.view")}
                  </button>
                ) : null}
                {working ? (
                  <button className="btn btn-sm" onClick={cancel}>
                    {t("tr.cancel")}
                  </button>
                ) : null}
                {tr.status === "error" ? (
                  <button className="btn btn-sm" onClick={() => translate()} disabled={busy}>
                    {t("tr.retry")}
                  </button>
                ) : null}
              </div>
            </div>
          ) : estimate && estimate.aiAvailable ? (
            <div className="stack" style={{ gap: 8 }}>
              <p style={{ margin: 0 }}>{estimate.remainingWords === null
                  ? t("tr.estimateUnlimited", { w: estimate.words })
                  : t("tr.estimate", { w: estimate.words, r: estimate.remainingWords })}</p>
              {estimate.fits ? (
                <button className="btn btn-primary" onClick={() => translate()} disabled={busy}>
                  <Icon name="spark" size={18} />
                  {t("tr.translateChapter")}
                </button>
              ) : (
                <>
                  <Notice>
                    {t("tr.notFits")} {t("tr.renews", { d: formatDate(estimate.resetAt, locale) })}
                  </Notice>
                  {estimate.suggestedRange ? (
                    <button className="btn btn-primary" onClick={() => translate({ start: estimate.suggestedRange!.start, end: estimate.suggestedRange!.end })} disabled={busy}>
                      {t("tr.translateRange", { n: estimate.suggestedRange.end - estimate.suggestedRange.start + 1 })}
                    </button>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
          {error ? <Notice kind="error">{error}</Notice> : null}

          <details>
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>{t("tr.glossary")}</summary>
            <ul>
              {glossary.map((g) => (
                <li key={g.source}>
                  «{g.source}» → «{g.target}»{" "}
                  <button className="btn-link" onClick={() => removeTerm(g.source)}>
                    {t("tr.glossaryRemove")}
                  </button>
                </li>
              ))}
            </ul>
            <form className="row" onSubmit={addTerm}>
              <input type="text" placeholder={t("tr.glossarySource")} value={gSource} onChange={(e) => setGSource(e.target.value)} style={{ flex: 1, minWidth: 120 }} aria-label={t("tr.glossarySource")} />
              <input type="text" placeholder={t("tr.glossaryTarget")} value={gTarget} onChange={(e) => setGTarget(e.target.value)} style={{ flex: 1, minWidth: 120 }} aria-label={t("tr.glossaryTarget")} />
              <button className="btn btn-sm" disabled={!gSource.trim() || !gTarget.trim()}>
                {t("tr.glossaryAdd")}
              </button>
            </form>
          </details>
        </>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        {t("tr.note")}
      </p>
      {estimate?.aiProvider === "freeai" ? (
        <p className="small muted" style={{ margin: 0 }}>
          {t("ai.freeaiNotice")}
        </p>
      ) : null}
      <button className="btn" onClick={onClose}>
        {t("common.close")}
      </button>
    </Sheet>
  );
}
