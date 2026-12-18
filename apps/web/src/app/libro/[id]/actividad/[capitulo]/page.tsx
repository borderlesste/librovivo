"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ActivityDto, AnswerFeedback } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { useServerText, useT } from "@/i18n";
import { Header, Notice } from "@/components/ui";
import { AiConsentCard } from "@/components/AiConsentCard";
import { Icon } from "@/components/Icon";
import { ReportAiButton } from "@/components/ReportAiButton";

export default function ActivityPage() {
  const t = useT();
  const st = useServerText();
  const router = useRouter();
  const { id, capitulo } = useParams<{ id: string; capitulo: string }>();
  const chapter = Number(capitulo);
  const [act, setAct] = useState<ActivityDto | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerFeedback>>({});
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    (async () => {
      try {
        // Reabrir la misma actividad no consume otra; se reanuda donde se dejó.
        const a = await api<ActivityDto>(`/books/${id}/activities/${chapter}`, { method: "POST", body: {} });
        setAct(a);
        setAnswers(a.answers);
        const firstOpen = a.questions.findIndex((q) => !a.answers[q.id]);
        setCurrent(firstOpen < 0 ? Math.max(0, a.questions.length - 1) : firstOpen);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : t("common.error"));
      }
    })();
  }, [id, chapter, t, reloadKey]);

  async function choose(qid: string, choice: number) {
    if (!act?.id || answers[qid]) return;
    setBusy(true);
    try {
      const fb = await api<AnswerFeedback>(`/activities/${act.id}/answer`, { body: { questionId: qid, choice } });
      setAnswers((a) => ({ ...a, [qid]: fb }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  async function skip() {
    if (act?.id) await api(`/activities/${act.id}/skip`, { method: "POST", body: {} }).catch(() => undefined);
    router.push(nextHref);
  }

  const nextHref = act && !act.isLastChapter ? `/libro/${id}/leer?capitulo=${chapter + 1}` : `/libro/${id}`;

  if (error) {
    return (
      <>
        <Header back={`/libro/${id}/leer`} />
        <main id="contenido" className="page stack">
          <Notice>{error}</Notice>
          {!act ? (
            <button
              className="btn btn-primary"
              onClick={() => {
                setError(null);
                setReloadKey((k) => k + 1);
              }}
            >
              {t("act.retry")}
            </button>
          ) : null}
          <Link className="btn" href={`/libro/${id}/leer`}>
            {t("act.keepReading")}
          </Link>
        </main>
      </>
    );
  }
  if (!act) {
    return (
      <>
        <Header back={`/libro/${id}/leer`} />
        <main id="contenido" className="page">
          <p className="muted">{t("common.loading")}</p>
        </main>
      </>
    );
  }

  if (act.status !== "ready" || act.questions.length === 0) {
    return (
      <>
        <Header back={`/libro/${id}/leer`} />
        <main id="contenido" className="page stack">
          <h1 style={{ fontSize: "1.7rem" }}>{t("act.title")}</h1>
          {act.needsConsent ? (
            <AiConsentCard onAccepted={() => setReloadKey((k) => k + 1)} />
          ) : (
            <Notice>{st(act.message, "act.noMaterial")}</Notice>
          )}
          <Link className="btn btn-primary" href={nextHref}>
            {t("act.keepReading")}
          </Link>
        </main>
      </>
    );
  }

  const q = act.questions[current]!;
  const fb = answers[q.id];
  const allDone = act.questions.every((x) => answers[x.id]);
  const correct = act.questions.filter((x) => answers[x.id]?.correct).length;

  return (
    <>
      <Header back={`/libro/${id}/leer`} />
      <main id="contenido" className="page stack">
        <div>
          <h1 style={{ fontSize: "1.7rem" }}>{t("act.title")}</h1>
          <span className="small muted">
            {act.chapterTitle} · {t("act.question", { x: current + 1, y: act.questions.length })}
          </span>
          {act.simulated ? (
            <>
              {" "}
              <span className="badge neutral">{t("chat.simulated")}</span>
            </>
          ) : null}
          {act.id ? (
            <div>
              <ReportAiButton target="activity" id={act.id} reported={act.reported} />
            </div>
          ) : null}
        </div>
        <h2 style={{ fontSize: "1.5rem" }}>{q.prompt}</h2>
        <div className="stack" role="group" aria-label={q.prompt}>
          {q.options.map((o, i) => {
            const cls = fb ? (i === fb.correctOption ? "correct" : i === fb.choice ? "wrong" : "") : "";
            return (
              <button key={i} className={`option ${cls}`} disabled={!!fb || busy} onClick={() => choose(q.id, i)} aria-pressed={fb?.choice === i}>
                {o}
              </button>
            );
          })}
        </div>
        {fb ? (
          <div className="stack" aria-live="polite" style={{ gap: 6 }}>
            <p style={{ margin: 0 }}>
              <strong>{fb.correct ? t("act.correct") : t("act.wrong")}</strong> {fb.explanation}
            </p>
            <Link className="btn-link with-icon" href={`/libro/${id}/leer?cita=${fb.passageId}`}>
              {t("chat.seePassage")}
              <Icon name="forward" size={18} />
            </Link>
          </div>
        ) : null}
        {fb && current < act.questions.length - 1 ? (
          <button className="btn btn-primary" onClick={() => setCurrent((c) => c + 1)}>
            {t("act.next")}
          </button>
        ) : null}
        {allDone ? (
          <>
            <Notice kind="info">{t("act.done", { c: correct, t: act.questions.length })}</Notice>
            <Link className="btn btn-primary" href={nextHref}>
              {t("act.keepReading")}
            </Link>
          </>
        ) : null}
        {!allDone ? (
          <button className="btn-link" onClick={skip}>
            {t("act.skip")}
          </button>
        ) : null}
      </main>
    </>
  );
}
