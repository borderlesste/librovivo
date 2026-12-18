"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  DICTATION_MAX_SECONDS,
  startDictation,
  voiceInputMode,
  type BookDetailDto,
  type ConversationDto,
  type DictationError,
  type DictationSession,
  type MessageDto,
  type SpeechEngine,
  type VoiceInputMode,
  LANG_NAMES,
} from "@libro-vivo/core/client";
import { api, ApiError, newKey } from "@/lib/api";
import { canRecordInBrowser, loadSpeechRecognition, nativeDictationAvailable, speechEngine } from "@/lib/voice";
import { formatDate, useLocale, useServerText, useT } from "@/i18n";
import { Header, Notice, Sheet } from "@/components/ui";
import { AiConsentCard } from "@/components/AiConsentCard";
import { Icon } from "@/components/Icon";
import { ReportAiButton } from "@/components/ReportAiButton";

const MAX_SECONDS = DICTATION_MAX_SECONDS;

function Message({
  m,
  bookId,
  t,
  sim,
  engine,
  onSpeakError,
}: {
  m: MessageDto;
  bookId: string;
  t: ReturnType<typeof useT>;
  sim: boolean;
  engine: SpeechEngine | null;
  onSpeakError: (err: unknown, lang: string) => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const canSpeak = !!engine;
  function speak() {
    if (!engine) return;
    // Síntesis genérica del dispositivo (TextToSpeech de Android o la del navegador); no se imita ninguna voz.
    setSpeaking(true);
    const lang = m.lang || "es";
    void engine
      .cancel()
      .then(() => engine.speak(m.content, { lang }))
      .catch((err) => onSpeakError(err, lang))
      .finally(() => setSpeaking(false));
  }
  function stopSpeaking() {
    void engine?.cancel();
    setSpeaking(false);
  }
  if (m.role === "user") return <div className="bubble user">{m.content}</div>;
  return (
    <div className={`bubble assistant ${m.status !== "ok" ? "abstained" : ""}`}>
      {m.content}
      {m.citations.map((c) => (
        <Link key={c.passageId} className="cite" href={`/libro/${bookId}/leer?cita=${c.passageId}&desde=chat`}>
          <span className="cite-label">
            {t("chat.seePassage")}
            <Icon name="forward" size={16} />
          </span>
          <span className="excerpt">«{c.excerpt}»</span>
        </Link>
      ))}
      <div className="row" style={{ marginTop: 6, gap: 4 }}>
        {canSpeak ? (
          <button className="btn-link small with-icon" onClick={speaking ? stopSpeaking : speak}>
            <Icon name={speaking ? "stop" : "speaker"} size={18} />
            {t("chat.listen")}
          </button>
        ) : null}
        {(m.simulated || sim) && m.status === "ok" ? <span className="badge neutral">{t("chat.simulated")}</span> : null}
        <ReportAiButton target="chat_message" id={m.id} reported={m.reported} />
      </div>
    </div>
  );
}

function Conversation() {
  const t = useT();
  const locale = useLocale();
  const st = useServerText();
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const [conv, setConv] = useState<ConversationDto | null>(null);
  const [book, setBook] = useState<BookDetailDto | null>(null);
  const [text, setText] = useState("");
  const [viaVoice, setViaVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [confirmSpoilers, setConfirmSpoilers] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const pendingKey = useRef<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const explainDone = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const dictation = useRef<DictationSession | null>(null);
  const [engine, setEngine] = useState<SpeechEngine | null>(null);
  const [nativeVoice, setNativeVoice] = useState(false);
  const [canRecord, setCanRecord] = useState(false);

  useEffect(() => {
    // Se decide en el cliente: depende de si es la app de Android o un navegador.
    setNativeVoice(nativeDictationAvailable());
    setCanRecord(canRecordInBrowser());
    void speechEngine().then(setEngine);
    return () => {
      dictation.current?.cancel();
      void speechEngine().then((e) => e?.cancel());
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const [c, b] = await Promise.all([api<ConversationDto>(`/books/${id}/conversation`), api<BookDetailDto>(`/books/${id}`)]);
      setConv(c);
      setBook(b);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }, [id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [conv?.messages.length]);

  const send = useCallback(
    async (payload: { question?: string; mode?: "question" | "explain"; selection?: { passageId: string; text: string }; viaVoice?: boolean }) => {
      setBusy(true);
      setError(null);
      // La misma clave se reutiliza si el envío falla por red: el servidor no duplica ni cobra dos veces.
      pendingKey.current ??= newKey();
      try {
        const m = await api<MessageDto>(`/books/${id}/conversation/ask`, { body: { ...payload, requestKey: pendingKey.current } });
        pendingKey.current = null;
        setText("");
        setViaVoice(false);
        setVoiceNote(null);
        const c = await api<ConversationDto>(`/books/${id}/conversation`);
        c.messages = c.messages.map((x) => (x.id === m.id ? { ...x, simulated: m.simulated } : x));
        setConv(c);
      } catch (err) {
        if (err instanceof ApiError && err.code !== "offline" && err.status < 500) pendingKey.current = null;
        if (err instanceof ApiError && err.code === "ai_consent_required") void load();
        setError(err instanceof ApiError ? err.message : t("common.error"));
      } finally {
        setBusy(false);
      }
    },
    [id, t],
  );

  // «Explicar pasaje» llega desde el lector con la selección en sessionStorage (no en la URL).
  useEffect(() => {
    if (!conv || explainDone.current || search.get("explicar") !== "1") return;
    explainDone.current = true;
    try {
      const raw = window.sessionStorage.getItem("lv-explain");
      window.sessionStorage.removeItem("lv-explain");
      const sel = raw ? JSON.parse(raw) : null;
      if (sel?.bookId === id && sel.passageId && sel.text) void send({ mode: "explain", selection: { passageId: sel.passageId, text: sel.text } });
    } catch {
      /* nada que explicar */
    }
  }, [conv, search, id, send]);

  async function toggleSpoilers() {
    if (!conv) return;
    if (!conv.spoilersAllowed) {
      setConfirmSpoilers(true);
      return;
    }
    await api(`/books/${id}/conversation/spoilers`, { method: "PUT", body: { allowed: false } });
    await load();
  }

  async function allowSpoilers() {
    await api(`/books/${id}/conversation/spoilers`, { method: "PUT", body: { allowed: true, confirmed: true } });
    setConfirmSpoilers(false);
    await load();
  }

  const dictationMessage = useCallback(
    (code: DictationError) =>
      t(code === "denied" ? "chat.micDenied" : code === "no_speech" ? "chat.noSpeech" : code === "unavailable" ? "chat.voiceServiceMissing" : "chat.voiceError"),
    [t],
  );

  // App de Android: reconocimiento de voz nativo. Solo al pulsar; máx. 30 s; el texto se revisa antes de enviar.
  async function startNativeDictation() {
    setError(null);
    setVoiceNote(null);
    setRecording(true);
    setSeconds(0);
    startedAt.current = Date.now();
    try {
      const { plugin } = await loadSpeechRecognition();
      dictation.current = await startDictation(
        plugin,
        { lang: locale, maxSeconds: MAX_SECONDS },
        {
          onPartial: (s) => setText(s),
          onResult: (s) => {
            setText(s);
            setViaVoice(true);
            setVoiceNote(t("chat.reviewVoice"));
          },
          onError: (code) => setVoiceNote(dictationMessage(code)),
          onEnd: () => {
            dictation.current = null;
            setRecording(false);
          },
        },
      );
    } catch {
      dictation.current = null;
      setRecording(false);
      setVoiceNote(t("chat.voiceError"));
    }
  }

  function stopVoice() {
    if (dictation.current) dictation.current.stop();
    else if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
    // Si el dictado aún no había arrancado, el botón de parar nunca debe quedarse sin efecto.
    else setRecording(false);
  }

  const speakError = useCallback(
    (err: unknown, lang: string) =>
      setVoiceNote(
        err instanceof Error && err.name === "NoVoiceError" ? t("listen.noVoiceStop", { lang: LANG_NAMES[lang] ?? lang }) : t("listen.error"),
      ),
    [t],
  );

  // Navegador con transcripción en el servidor: graba (solo al pulsar; máx. 30 s) y el servidor transcribe.
  async function startRecording() {
    setError(null);
    setVoiceNote(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceNote(t("chat.micDenied"));
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setVoiceNote(t("chat.micDenied"));
      return;
    }
    chunks.current = [];
    const rec = new MediaRecorder(stream);
    recorder.current = rec;
    rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      setRecording(false);
      const durationMs = Date.now() - startedAt.current;
      const blob = new Blob(chunks.current, { type: rec.mimeType || "audio/webm" });
      chunks.current = [];
      const form = new FormData();
      form.set("audio", blob, "pregunta.webm");
      form.set("durationMs", String(Math.min(durationMs, MAX_SECONDS * 1000)));
      setBusy(true);
      try {
        const r = await api<{ text: string; simulated: boolean }>(`/books/${id}/voice`, { form });
        setText(r.text);
        setViaVoice(true);
        setVoiceNote(`${t("chat.reviewVoice")}${r.simulated ? ` (${t("chat.simulated")})` : ""}`);
      } catch (err) {
        setVoiceNote(err instanceof ApiError ? err.message : t("chat.micDenied"));
      } finally {
        setBusy(false);
      }
    };
    startedAt.current = Date.now();
    rec.start();
    setRecording(true);
    setSeconds(0);
  }

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      const s = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(s);
      if (s > MAX_SECONDS + 2) {
        // Límite duro: pase lo que pase con el motor de voz, la escucha termina.
        dictation.current?.cancel();
        dictation.current = null;
        if (recorder.current?.state === "recording") recorder.current.stop();
        setRecording(false);
      } else if (s >= MAX_SECONDS && !dictation.current && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => clearInterval(id);
  }, [recording]);

  if (!conv || !book) {
    return (
      <>
        <Header back={`/libro/${id}/leer`} />
        <main id="contenido" className="page">
          {error ? <Notice kind="error">{error}</Notice> : <p className="muted">{t("common.loading")}</p>}
        </main>
      </>
    );
  }

  const hidden = !conv.spoilersAllowed ? conv.messages.filter((m) => m.scope === "unrestricted") : [];
  const visible = conv.spoilersAllowed || showHidden ? conv.messages : conv.messages.filter((m) => m.scope === "safe");
  const outOfQuestions = conv.quota.questions !== null && conv.quota.questions <= 0;
  const outOfVoice = conv.quota.voiceQuestions !== null && conv.quota.voiceQuestions <= 0;
  const chapterTitle = book.chapters[book.resumeChapter]?.title;
  const voiceMode: VoiceInputMode = voiceInputMode({ nativeAvailable: nativeVoice, serverTranscription: conv.voice.serverTranscription, canRecord });

  return (
    <>
      <Header back={`/libro/${id}/leer`} title={book.title} />
      <main id="contenido" className="page stack">
        <div>
          <h1 style={{ fontSize: "1.7rem" }}>{t("chat.title")}</h1>
          <span className="small muted">
            {book.title}
            {chapterTitle ? ` · ${chapterTitle}` : ""}
          </span>
        </div>
        <div className="row">
          <button className="chip" aria-pressed={!conv.spoilersAllowed} onClick={toggleSpoilers}>
            {conv.spoilersAllowed ? t("chat.spoilersOn") : t("chat.noSpoilers")}
          </button>
        </div>
        {!conv.ai.available && conv.ai.needsConsent ? <AiConsentCard onAccepted={load} /> : null}
        {!conv.ai.available && !conv.ai.needsConsent ? (
          <Notice>
            <strong>{t("chat.unavailable")}.</strong> {st(conv.ai.message, "chat.unavailableGeneric")}
          </Notice>
        ) : null}

        {conv.ai.available && conv.ai.provider === "freeai" ? (
          <p className="small muted" style={{ margin: 0 }}>
            {t("ai.freeaiNotice")}
          </p>
        ) : null}
        {hidden.length ? (
          <div className="hidden-group small">
            {t("chat.hidden", { n: hidden.length })} ·{" "}
            <button className="btn-link" onClick={() => setShowHidden((v) => !v)}>
              {showHidden ? t("chat.hide") : t("chat.show")}
            </button>
          </div>
        ) : null}

        <div className="chat" aria-live="polite">
          {visible.map((m) => (
            <Message key={m.id} m={m} bookId={id} t={t} sim={conv.ai.simulated} engine={engine} onSpeakError={speakError} />
          ))}
          {busy ? <div className="bubble assistant abstained">{t("chat.thinking")}</div> : null}
          <div ref={endRef} />
        </div>

        {conv.ai.available && conv.suggestions.length && !busy ? (
          <div className="row" aria-label={t("chat.suggestions")}>
            {conv.suggestions.map((s) => (
              <button key={s} className="chip" onClick={() => send({ question: s })} disabled={outOfQuestions}>
                {s}
              </button>
            ))}
          </div>
        ) : null}

        {error ? <Notice kind="error">{error}</Notice> : null}
        {voiceNote ? <Notice kind="info">{voiceNote}</Notice> : null}
        {outOfQuestions ? <Notice>{t("quota.exhausted", { d: formatDate(conv.quota.resetAt, locale) })}</Notice> : null}

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) void send({ question: text.trim(), viaVoice });
          }}
        >
          <label className="sr-only" htmlFor="question">
            {t("chat.placeholder")}
          </label>
          <textarea
            id="question"
            rows={1}
            maxLength={500}
            placeholder={t("chat.placeholder")}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
            }}
            readOnly={recording}
            disabled={!conv.ai.available || outOfQuestions}
          />
          {text.trim() && !recording ? (
            <button className="btn btn-primary" disabled={busy || !conv.ai.available}>
              {t("chat.send")}
            </button>
          ) : voiceMode === "none" ? null : (
            <button
              type="button"
              className={`mic ${recording ? "recording" : ""}`}
              onClick={recording ? stopVoice : voiceMode === "native" ? startNativeDictation : startRecording}
              disabled={!recording && (busy || !conv.ai.available || outOfVoice || outOfQuestions)}
              aria-label={recording ? t("chat.stop") : t("chat.mic")}
            >
              {recording ? (
                <Icon name="stop" size={26} />
              ) : (
                <Icon name="mic" size={26} />
              )}
            </button>
          )}
        </form>
        {recording ? (
          <p className="small" role="status" style={{ margin: 0 }}>
            {t(voiceMode === "native" ? "chat.listening" : "chat.recording", { s: seconds })}
          </p>
        ) : null}
        {voiceMode === "native" && !recording && conv.ai.available ? (
          <p className="small muted" style={{ margin: 0 }}>
            {t("chat.nativeVoiceNote")}
          </p>
        ) : null}
        {voiceMode === "none" && conv.ai.available ? (
          <p className="small muted" style={{ margin: 0 }}>
            {t("chat.voiceAndroidOnly")}
          </p>
        ) : null}
        <p className="small muted" style={{ margin: 0 }}>
          {conv.quota.questions === null
            ? t("chat.quotaVoice", { v: conv.quota.voiceQuestions ?? "∞", d: formatDate(conv.quota.resetAt, locale) })
            : t("chat.quota", { q: conv.quota.questions, v: conv.quota.voiceQuestions ?? "∞", d: formatDate(conv.quota.resetAt, locale) })}
        </p>
      </main>

      <Sheet open={confirmSpoilers} onClose={() => setConfirmSpoilers(false)} labelledBy="spoil-title">
        <h2 id="spoil-title">{t("chat.disableTitle")}</h2>
        <p style={{ margin: 0 }}>{t("chat.disableBody")}</p>
        <div className="row">
          <button className="btn btn-primary" onClick={allowSpoilers}>
            {t("chat.disableYes")}
          </button>
          <button className="btn" onClick={() => setConfirmSpoilers(false)}>
            {t("common.cancel")}
          </button>
        </div>
      </Sheet>
    </>
  );
}

export default function ConversationPage() {
  return (
    <Suspense>
      <Conversation />
    </Suspense>
  );
}
