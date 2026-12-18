"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BookDetailDto, ChapterContentDto, PassageDto, ProgressDto } from "@libro-vivo/core/client";
import { LANG_NAMES, pickVoice, voicesFor } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { useLocale, useT } from "@/i18n";
import { Header, Notice, Sheet } from "@/components/ui";
import { LanguageSheet } from "./LanguageSheet";
import { LISTEN_RATES, useReadAloud, type ListenItem } from "./useReadAloud";
import { Icon } from "@/components/Icon";

const FONT_SIZES = [17, 20, 23, 27];
type Page = [number, number];
type EndPanel = null | "chapter" | "book";

function readFontStep(): number {
  try {
    const v = Number(window.localStorage.getItem("lv-font"));
    return Number.isInteger(v) && v >= 0 && v < FONT_SIZES.length ? v : 1;
  } catch {
    return 1;
  }
}

function PassageView({
  p,
  translated,
  highlight,
  speaking = false,
  showOriginal,
  onToggleOriginal,
  onReport,
  t,
}: {
  p: PassageDto;
  translated: boolean;
  highlight: boolean;
  speaking?: boolean;
  showOriginal: boolean;
  onToggleOriginal: () => void;
  onReport?: () => void;
  t: ReturnType<typeof useT>;
}) {
  const tr = translated ? p.translated : undefined;
  const text = tr?.status === "ok" && tr.text ? tr.text : p.text;
  const extra = translated ? (
    tr?.status === "ok" ? (
      <>
        <button type="button" className="tr-tag" onClick={onToggleOriginal} aria-expanded={showOriginal}>
          {t("reader.seeOriginal")}
        </button>
        {showOriginal ? (
          <span className="orig" lang="und">
            {p.text}
            {onReport ? (
              <button type="button" className="tr-fail" onClick={onReport}>
                {t("tr.report")}
              </button>
            ) : null}
          </span>
        ) : null}
      </>
    ) : (
      <span className="tr-fail">{t("reader.untranslated")}</span>
    )
  ) : null;
  const cls = [highlight ? "highlight" : "", speaking ? "speaking" : ""].filter(Boolean).join(" ") || undefined;
  const common = { "data-pid": p.id, "data-anchor": p.anchor, className: cls } as const;
  if (p.kind === "h")
    return (
      <h2 {...common} className={`passage-h ${cls ?? ""}`}>
        {text}
        {extra}
      </h2>
    );
  if (p.kind === "quote")
    return (
      <blockquote {...common}>
        {text}
        {extra}
      </blockquote>
    );
  return (
    <p {...common}>
      {p.kind === "li" ? "• " : ""}
      {text}
      {extra}
    </p>
  );
}

function Reader() {
  const t = useT();
  const router = useRouter();
  const search = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const citeId = search.get("cita");
  const fromChat = search.get("desde") === "chat";
  const jumpChapter = search.get("capitulo");

  const [book, setBook] = useState<BookDetailDto | null>(null);
  const [content, setContent] = useState<ChapterContentDto | null>(null);
  const [viewLang, setViewLangState] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [fontStep, setFontStep] = useState(1);
  const [pageHeight, setPageHeight] = useState(420);
  const [endPanel, setEndPanel] = useState<EndPanel>(null);
  const [progress, setProgress] = useState<ProgressDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [langOpen, setLangOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [results, setResults] = useState<Array<{ anchor: string; chapterIdx: number; snippet: string }>>([]);
  const [selection, setSelection] = useState<{ passageId: string; text: string } | null>(null);
  const [openOriginals, setOpenOriginals] = useState<Set<string>>(new Set());
  const citation = !!citeId;
  const measureRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const locale = useLocale();
  const [voiceOpen, setVoiceOpen] = useState(false);

  // Lectura en voz alta: el motor avisa al pasar de pasaje para seguir de página y al terminar el capítulo.
  const latest = useRef<{ content: ChapterContentDto | null; pages: Page[]; pageIdx: number }>({ content: null, pages: [], pageIdx: 0 });
  const nextRef = useRef<() => Promise<void>>(async () => undefined);
  const confirmRef = useRef<() => Promise<ProgressDto | undefined>>(async () => undefined);
  const listen = useReadAloud({
    onPassage: (i) => {
      const { content: c, pages: pg, pageIdx: cur } = latest.current;
      if (!c) return;
      const tp = pg.findIndex(([s, e]) => i >= s && i <= e);
      if (tp < 0 || tp === cur) return;
      // Escuchar una página completa cuenta como leerla.
      if (tp > cur) void confirmRef.current();
      setAnchor(c.passages[pg[tp]![0]]!.anchor);
    },
    onEnd: () => void nextRef.current(),
  });
  const stopListening = listen.stop;

  useEffect(() => setFontStep(readFontStep()), []);
  // Los avisos bajo la página (error de voz, falta de voz) restan su altura: así no empujan los botones
  // de abajo detrás de la barra fija de páginas.
  const noticeRef = useRef<HTMLDivElement | null>(null);
  const [noticeH, setNoticeH] = useState(0);
  useEffect(() => {
    const el = noticeRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setNoticeH(el.offsetHeight ? el.offsetHeight + 10 : 0));
    ro.observe(el);
    return () => ro.disconnect();
  });
  useEffect(() => {
    const update = () => setPageHeight(Math.max(160, Math.min(900, window.innerHeight - 365 - noticeH)));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [noticeH]);

  const loadChapter = useCallback(
    async (idx: number, lang: string | null, targetAnchor: string | null) => {
      const c = await api<ChapterContentDto>(`/books/${id}/chapters/${idx}${lang ? `?lang=${encodeURIComponent(lang)}` : ""}`);
      setContent(c);
      setAnchor(targetAnchor ?? c.passages[0]?.anchor ?? null);
      setEndPanel(null);
      setOpenOriginals(new Set());
    },
    [id],
  );

  // Carga inicial: cita, salto por índice o punto de reanudación.
  useEffect(() => {
    (async () => {
      try {
        const b = await api<BookDetailDto>(`/books/${id}`);
        setBook(b);
        const lang = b.viewLang && b.viewLang !== b.language ? b.viewLang : null;
        setViewLangState(lang);
        if (citeId) {
          const loc = await api<{ anchor: string; chapterIdx: number }>(`/books/${id}/passages/${citeId}`);
          await loadChapter(loc.chapterIdx, lang, loc.anchor);
        } else if (jumpChapter !== null) {
          const idx = Math.max(0, Math.min(b.chapters.length - 1, Number(jumpChapter) || 0));
          await loadChapter(idx, lang, null);
        } else {
          await loadChapter(b.resumeChapter, lang, b.resumeAnchor);
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : t("common.error"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, citeId, jumpChapter]);

  const translated = !!viewLang && !!content?.translation;

  // Cambiar de capítulo o de idioma detiene la lectura en voz alta.
  useEffect(() => {
    stopListening();
  }, [content?.chapter.idx, viewLang, stopListening]);

  // Paginación por medición: la cantidad de páginas cambia con pantalla, letra o idioma; se conserva el ancla.
  useLayoutEffect(() => {
    if (!content || !measureRef.current) return;
    const nodes = Array.from(measureRef.current.children) as HTMLElement[];
    const out: Page[] = [];
    let start = 0;
    let used = 0;
    nodes.forEach((n, i) => {
      const style = getComputedStyle(n);
      const h = n.offsetHeight + Number.parseFloat(style.marginTop) + Number.parseFloat(style.marginBottom);
      if (i > start && used + h > pageHeight) {
        out.push([start, i - 1]);
        start = i;
        used = 0;
      }
      used += h;
    });
    if (content.passages.length) out.push([start, content.passages.length - 1]);
    setPages(out);
  }, [content, translated, fontStep, pageHeight, openOriginals]);

  useEffect(() => {
    if (!content || pages.length === 0) return;
    const pi = content.passages.findIndex((p) => p.anchor === anchor);
    const target = pi < 0 ? 0 : pages.findIndex(([s, e]) => pi >= s && pi <= e);
    setPageIdx(Math.max(0, target));
  }, [pages, anchor, content]);

  // Guarda la posición (referencia al pasaje) al navegar; nunca en vista de cita.
  const lastSaved = useRef<string | null>(null);
  useEffect(() => {
    // Abrir el lector también registra la apertura (para «En lectura»).
    if (citation || !content || !pages[pageIdx]) return;
    const a = content.passages[pages[pageIdx]![0]]!.anchor;
    if (lastSaved.current === a) return;
    lastSaved.current = a;
    const timer = setTimeout(() => void api(`/books/${id}/resume`, { body: { anchor: a } }).catch(() => undefined), 300);
    return () => clearTimeout(timer);
  }, [pageIdx, pages, content, citation, id]);

  useEffect(() => {
    if (citation && citeId) {
      const el = pageRef.current?.querySelector(`[data-pid="${citeId}"]`);
      (el as HTMLElement | null)?.scrollIntoView({ block: "center" });
    }
  }, [citation, citeId, pageIdx, pages]);

  const page = pages[pageIdx];
  const visible = useMemo(() => (content && page ? content.passages.slice(page[0], page[1] + 1) : []), [content, page]);
  const isLastPage = pageIdx >= pages.length - 1;
  const isLastChapter = content ? content.chapter.idx >= content.chapterCount - 1 : false;

  /** Avanzar desde una página visualizada en el flujo normal confirma solo ese intervalo. */
  async function confirmPage() {
    if (!content || !page) return;
    const s = content.passages[page[0]]!;
    const e = content.passages[page[1]]!;
    try {
      const p = await api<ProgressDto>(`/books/${id}/progress`, { body: { start: s.start, end: e.end } });
      setProgress(p);
      return p;
    } catch {
      return undefined;
    }
  }

  async function next() {
    setSelection(null);
    const p = await confirmPage();
    if (!isLastPage) {
      const ni = pages[pageIdx + 1]![0];
      setAnchor(content!.passages[ni]!.anchor);
      if (listen.status !== "idle") listen.jumpTo(ni, listen.status === "playing");
      return;
    }
    listen.stop();
    if (isLastChapter) {
      const last = content!.passages.at(-1)!.anchor;
      await api(`/books/${id}/resume`, { body: { anchor: last, atEnd: true } }).catch(() => undefined);
      setProgress(p ?? progress);
      setEndPanel("book");
    } else setEndPanel("chapter");
  }

  async function prev() {
    setSelection(null);
    setEndPanel(null);
    if (pageIdx > 0) {
      const pi = pages[pageIdx - 1]![0];
      setAnchor(content!.passages[pi]!.anchor);
      if (listen.status !== "idle") listen.jumpTo(pi, listen.status === "playing");
      return;
    }
    if (content && content.chapter.idx > 0) {
      const prevIdx = content.chapter.idx - 1;
      const c = await api<ChapterContentDto>(`/books/${id}/chapters/${prevIdx}${viewLang ? `?lang=${viewLang}` : ""}`);
      setContent(c);
      setAnchor(c.passages.at(-1)?.anchor ?? null);
    }
  }

  async function goToChapter(idx: number, a: string | null = null) {
    setSearchOpen(false);
    listen.stop();
    await loadChapter(idx, viewLang, a);
  }

  async function setView(lang: string | null) {
    setViewLangState(lang);
    await api(`/books/${id}/view-lang`, { method: "PUT", body: { lang } }).catch(() => undefined);
    if (content) {
      const keep = page ? content.passages[page[0]]!.anchor : anchor;
      await loadChapter(content.chapter.idx, lang, keep);
    }
  }

  function changeFont(delta: number) {
    const v = Math.max(0, Math.min(FONT_SIZES.length - 1, fontStep + delta));
    setFontStep(v);
    if (page && content) setAnchor(content.passages[page[0]]!.anchor);
    try {
      window.localStorage.setItem("lv-font", String(v));
    } catch {
      /* almacenamiento no disponible: se mantiene en memoria */
    }
  }

  // Selección de texto para «Explicar pasaje».
  useEffect(() => {
    const onSel = () => {
      const sel = window.getSelection();
      const text = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
      if (!sel || sel.rangeCount === 0 || text.length < 3) return;
      const node = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
      const host = node?.closest("[data-pid]") as HTMLElement | null;
      const focusNode = sel.focusNode instanceof Element ? sel.focusNode : sel.focusNode?.parentElement;
      const focusHost = focusNode?.closest("[data-pid]");
      if (!host || host !== focusHost || !pageRef.current?.contains(host)) return;
      const p = content?.passages.find((x) => x.id === host.dataset.pid);
      if (!p) return;
      // En la vista traducida se explica el pasaje original completo.
      const original = translated && p.translated?.status === "ok" ? p.text : text;
      setSelection({ passageId: p.id, text: original.slice(0, 1200) });
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, [content, translated]);

  function explain() {
    if (!selection) return;
    try {
      window.sessionStorage.setItem("lv-explain", JSON.stringify({ bookId: id, ...selection }));
    } catch {
      /* sin almacenamiento de sesión: se usa la URL interna sin texto */
    }
    router.push(`/libro/${id}/conversacion?explicar=1`);
  }

  const [reported, setReported] = useState(false);
  async function report(passageId: string) {
    if (!content?.translation || !window.confirm(t("reader.reportConfirm"))) return;
    await api(`/translations/${content.translation.id}/report`, { body: { passageId, reason: "otro" } }).catch(() => undefined);
    setReported(true);
  }

  async function runSearch(e: React.FormEvent) {
    e.preventDefault();
    setResults(await api(`/books/${id}/search?q=${encodeURIComponent(searchQ)}`));
  }

  /** Texto que se escucha: el que se ve (traducción si está lista; si no, el original en su idioma). */
  function listenItems(): ListenItem[] {
    if (!content || !book) return [];
    return content.passages.map((p) => {
      const tr = translated ? p.translated : undefined;
      const ok = tr?.status === "ok" && !!tr.text;
      return { pid: p.id, text: ok ? tr!.text! : p.text, lang: ok && viewLang ? viewLang : (book.language ?? "es") };
    });
  }
  function startListening() {
    if (!content) return;
    let from = page ? page[0] : 0;
    if (endPanel) {
      setEndPanel(null);
      from = 0;
      setAnchor(content.passages[0]?.anchor ?? null);
    }
    listen.start(listenItems(), from);
  }
  function cycleRate() {
    const i = LISTEN_RATES.indexOf(listen.rate as (typeof LISTEN_RATES)[number]);
    listen.setRate(LISTEN_RATES[(i + 1) % LISTEN_RATES.length]!, listen.status === "playing");
  }
  latest.current = { content, pages, pageIdx };
  nextRef.current = next;
  confirmRef.current = confirmPage;

  if (error) {
    return (
      <>
        <Header back={`/libro/${id}`} />
        <main id="contenido" className="page">
          <Notice kind="error">{error}</Notice>
        </main>
      </>
    );
  }
  if (!book || !content) {
    return (
      <>
        <Header back={`/libro/${id}`} />
        <main id="contenido" className="page">
          <p className="muted">{t("common.loading")}</p>
        </main>
      </>
    );
  }

  const percent = progress?.percent ?? book.percent;
  const listenLang = translated && viewLang ? viewLang : (book.language ?? "es");
  const langVoices = voicesFor(listen.voices, listenLang);
  const chosenVoice = pickVoice(listen.voices, listenLang, listen.voiceURI);
  const rateLabel = new Intl.NumberFormat(locale).format(listen.rate);
  const listening = listen.status !== "idle";

  return (
    <>
      <Header back={`/libro/${id}`} title={book.title} />
      <main id="contenido" className="page" style={{ ["--reader-size" as any]: `${FONT_SIZES[fontStep]}px` }}>
        <div className="reader-top">
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: "1.5rem" }}>{content.chapter.title}</h1>
            <span className="small muted">
              {t("reader.chapterN", { n: content.chapter.idx + 1 })} · {t("lib.read", { p: percent })}
            </span>
          </div>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            {listen.supported && !citation ? (
              <button
                className="icon-btn"
                onClick={listening ? listen.stop : startListening}
                aria-label={listening ? t("listen.stop") : t("listen.start")}
                data-active={listening}
                title={listening ? t("listen.stop") : t("listen.start")}
              >
                <Icon name="listen" size={22} />
              </button>
            ) : null}
            <button className="icon-btn" onClick={() => setSearchOpen(true)} aria-label={t("reader.search")} title={t("reader.search")}>
              <Icon name="search" size={22} />
            </button>
            <button
              className="icon-btn"
              onClick={() => setLangOpen(true)}
              aria-label={`${t("reader.fontSize")} · ${t("reader.lang")}`}
              title={`${t("reader.fontSize")} · ${t("reader.lang")}`}
            >
              <Icon name="type" size={22} />
            </button>
          </div>
        </div>

        {book.viewLang || viewLang ? (
          <div className="seg" role="group" aria-label={t("reader.lang")} style={{ margin: "12px 0" }}>
            <button className="chip" aria-pressed={!viewLang} onClick={() => setView(null)}>
              {t("reader.original")}
            </button>
            <button className="chip" aria-pressed={!!viewLang} onClick={() => setView(book.viewLang ?? viewLang ?? book.translationTargets[0] ?? null)}>
              {t("reader.translated")}
            </button>
          </div>
        ) : null}
        {viewLang && !content.translation ? (
          <Notice>
            {t("reader.notTranslated")}{" "}
            <button className="btn-link" onClick={() => setLangOpen(true)}>
              {t("tr.translateChapter")}
            </button>
          </Notice>
        ) : null}
        {translated ? (
          <p className="small" style={{ margin: "4px 0" }}>
            <span className="badge">{t("reader.aiTranslation")}</span>{" "}
            {content.translation!.partial ? <span className="badge warn">{t("tr.status.partial")}</span> : null}{" "}
            {content.translation!.status === "queued" || content.translation!.status === "running" ? <span className="badge neutral">{t("tr.status.running")}</span> : null}
          </p>
        ) : null}

        {reported ? <Notice kind="info">{t("reader.reportThanks")}</Notice> : null}
        {citation ? (
          <Notice kind="info">
            <strong>{t("reader.citation")}.</strong> {t("reader.citationNote")}
          </Notice>
        ) : null}

        {/* Medidor oculto con el mismo ancho y tipografía. */}
        <div aria-hidden="true" style={{ position: "absolute", visibility: "hidden", left: 0, right: 0, pointerEvents: "none" }}>
          <div className="page" style={{ paddingTop: 0, paddingBottom: 0 }}>
            <div ref={measureRef} className="reader-page" style={{ maxHeight: "none", minHeight: 0, overflow: "visible", ["--reader-size" as any]: `${FONT_SIZES[fontStep]}px` }}>
              {content.passages.map((p) => (
                <PassageView key={p.id} p={p} translated={translated} highlight={false} showOriginal={openOriginals.has(p.id)} onToggleOriginal={() => undefined} t={t} />
              ))}
            </div>
          </div>
        </div>

        {endPanel ? (
          <section className="card stack" style={{ marginTop: 12 }} aria-live="polite">
            {endPanel === "chapter" ? (
              <>
                <h2>{t("reader.endOfChapter")}</h2>
                <button className="btn btn-primary" onClick={() => goToChapter(content.chapter.idx + 1)}>
                  {t("reader.nextChapter")}
                </button>
                {progress?.chapterRead ? (
                  <Link className="btn btn-mint" href={`/libro/${id}/actividad/${content.chapter.idx}`}>
                    <Icon name="practice" />
                    {t("reader.practice")}
                  </Link>
                ) : null}
              </>
            ) : (
              <>
                <h2>{t("reader.endOfBook")}</h2>
                {progress?.finished ? <Notice kind="info">{t("book.finished")}</Notice> : <Notice>{t("reader.gaps")}</Notice>}
                {progress?.chapterRead ? (
                  <Link className="btn btn-mint" href={`/libro/${id}/actividad/${content.chapter.idx}`}>
                    <Icon name="practice" />
                    {t("reader.practice")}
                  </Link>
                ) : null}
                <Link className="btn" href={`/libro/${id}`}>
                  {t("book.index")}
                </Link>
              </>
            )}
            <button className="btn-link with-icon" onClick={() => setEndPanel(null)}>
              <Icon name="back" size={18} />
              {t("reader.prev")}
            </button>
          </section>
        ) : (
          <div ref={pageRef} className="reader-page" style={{ height: pageHeight, maxHeight: "none" }} lang={translated ? (viewLang ?? undefined) : (book.language ?? undefined)}>
            {visible.map((p) => (
              <PassageView
                key={p.id}
                p={p}
                translated={translated}
                highlight={p.id === citeId}
                speaking={p.id === listen.currentPid}
                showOriginal={openOriginals.has(p.id)}
                onToggleOriginal={() =>
                  setOpenOriginals((s) => {
                    const n = new Set(s);
                    if (n.has(p.id)) n.delete(p.id);
                    else n.add(p.id);
                    return n;
                  })
                }
                onReport={content.translation ? () => void report(p.id) : undefined}
                t={t}
              />
            ))}
          </div>
        )}

        {citation ? (
          <div className="reader-actions">
            {fromChat ? (
              <Link className="btn btn-primary" href={`/libro/${id}/conversacion`}>
                {t("reader.backToChat")}
              </Link>
            ) : null}
            <Link className="btn" href={`/libro/${id}/leer`}>
              {t("reader.backToReading")}
            </Link>
          </div>
        ) : (
          <>
            <div ref={noticeRef} className="stack" style={{ gap: 8 }}>
              {listen.error === "no_voice" ? (
                <Notice kind="error">{t("listen.noVoiceStop", { lang: LANG_NAMES[listenLang] ?? listenLang })}</Notice>
              ) : listen.error ? (
                <Notice kind="error">{t("listen.error")}</Notice>
              ) : null}
              {listening && listen.voices.length > 0 && langVoices.length === 0 ? (
                <Notice>{t("listen.noVoice", { lang: LANG_NAMES[listenLang] ?? listenLang })}</Notice>
              ) : null}
            </div>
            {listening && !endPanel ? (
              <div className="listen-bar" role="group" aria-label={t("listen.reading")}>
                {listen.status === "playing" ? (
                  <button className="btn btn-sm btn-primary" onClick={listen.pause}>
                    <Icon name="pause" size={18} />
                    {t("listen.pause")}
                  </button>
                ) : (
                  <button className="btn btn-sm btn-primary" onClick={listen.resume}>
                    <Icon name="play" size={18} />
                    {t("listen.resume")}
                  </button>
                )}
                <button className="btn btn-sm" onClick={listen.stop}>
                  <Icon name="stop" size={18} />
                  {t("listen.stop")}
                </button>
                <button className="btn btn-sm" onClick={cycleRate} aria-label={`${t("listen.speed")}: ${rateLabel}×`}>
                  {rateLabel}×
                </button>
                <button className="btn btn-sm" onClick={() => setVoiceOpen(true)}>
                  <Icon name="voice" size={18} />
                  {t("listen.voice")}
                </button>
              </div>
            ) : !endPanel ? (
              <div className="reader-actions">
                <button className="btn" onClick={explain} disabled={!selection} aria-describedby="explain-hint">
                  <Icon name="explain" />
                  {t("reader.explain")}
                </button>
                <Link className="btn btn-primary" href={`/libro/${id}/conversacion`}>
                  <Icon name="chat" />
                  {t("reader.talk")}
                </Link>
              </div>
            ) : null}
            {!endPanel && !selection ? (
              <p id="explain-hint" className="sr-only">
                {t("reader.selectHint")}
              </p>
            ) : null}
            {!endPanel ? (
              <nav className="reader-bar" aria-label={t("reader.pages")}>
                <button className="btn-link with-icon" onClick={prev} disabled={pageIdx === 0 && content.chapter.idx === 0}>
                  <Icon name="back" size={18} />
                  {t("reader.prev")}
                </button>
                <span className="small muted" aria-live="polite">
                  {t("reader.page", { x: pageIdx + 1, y: Math.max(1, pages.length) })}
                </span>
                <button className="btn-link with-icon next" onClick={next}>
                  {t("reader.next")}
                  <Icon name="forward" size={18} />
                </button>
              </nav>
            ) : null}
          </>
        )}
      </main>

      <LanguageSheet
        open={langOpen}
        onClose={() => setLangOpen(false)}
        book={book}
        chapterIdx={content.chapter.idx}
        fontStep={fontStep}
        fontSteps={FONT_SIZES.length}
        onFont={changeFont}
        onBookChanged={async () => setBook(await api<BookDetailDto>(`/books/${id}`))}
        onShowTranslated={async (lang) => {
          setLangOpen(false);
          await setView(lang);
          setBook(await api<BookDetailDto>(`/books/${id}`));
        }}
        onTranslationProgress={async (lang) => {
          if (viewLang === lang && content) await loadChapter(content.chapter.idx, lang, page ? content.passages[page[0]]!.anchor : anchor);
        }}
      />

      <Sheet open={voiceOpen} onClose={() => setVoiceOpen(false)} labelledBy="voice-title">
        <h2 id="voice-title">{t("listen.voiceTitle")}</h2>
        <p className="small muted" style={{ margin: 0 }}>
          {LANG_NAMES[listenLang] ?? listenLang}
        </p>
        {langVoices.length ? (
          <div className="stack" role="radiogroup" aria-labelledby="voice-title" style={{ gap: 6 }}>
            {langVoices.map((v) => {
              const uri = v.voiceURI || v.name;
              return (
                <label key={uri} className="checkbox">
                  <input
                    type="radio"
                    name="voice"
                    checked={(chosenVoice?.voiceURI || chosenVoice?.name) === uri}
                    onChange={() => listen.setVoice(uri, listen.status === "playing")}
                  />
                  <span>
                    {v.name} <span className="small muted">· {v.localService ? t("listen.device") : t("listen.online")}</span>
                  </span>
                </label>
              );
            })}
          </div>
        ) : (
          <Notice>{t("listen.noVoice", { lang: LANG_NAMES[listenLang] ?? listenLang })}</Notice>
        )}
        <p className="small muted" style={{ margin: 0 }}>
          {t("listen.onlineNote")} {t("listen.keepOpen")}
        </p>
        <button className="btn" onClick={() => setVoiceOpen(false)}>
          {t("common.close")}
        </button>
      </Sheet>

      <Sheet open={searchOpen} onClose={() => setSearchOpen(false)} labelledBy="search-title">
        <h2 id="search-title">{t("reader.search")}</h2>
        <form onSubmit={runSearch} className="row" style={{ flexWrap: "nowrap" }}>
          <label className="sr-only" htmlFor="book-search">
            {t("reader.search")}
          </label>
          <input id="book-search" type="search" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} />
          <button className="btn btn-sm">{t("reader.searchButton")}</button>
        </form>
        <p className="small muted" style={{ margin: 0 }}>
          {t("reader.searchNote")}
        </p>
        <ul className="toc">
          {results.map((r) => (
            <li key={r.anchor}>
              <button onClick={() => goToChapter(r.chapterIdx, r.anchor)}>
                <span>
                  <span className="small muted">{t("reader.chapterN", { n: r.chapterIdx + 1 })}: </span>
                  {r.snippet}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button className="btn" onClick={() => setSearchOpen(false)}>
          {t("common.close")}
        </button>
      </Sheet>
    </>
  );
}

export default function ReaderPage() {
  return (
    <Suspense>
      <Reader />
    </Suspense>
  );
}
