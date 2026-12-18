"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { groupLibrary, type LibraryDto, type ProgressFilter } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { formatDate, useCategoryName, useLocale, useServerText, useT } from "@/i18n";
import { Cover, Header, Notice, ProgressBar } from "@/components/ui";
import { AdBanner } from "@/components/AdBanner";
import { ImportDialog } from "./ImportDialog";
import { Icon } from "@/components/Icon";

type Book = LibraryDto["books"][number];

export default function LibraryPage() {
  const t = useT();
  const locale = useLocale();
  const st = useServerText();
  const catName = useCategoryName();
  const [data, setData] = useState<LibraryDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [progress, setProgress] = useState<ProgressFilter>("all");
  const [importOpen, setImportOpen] = useState(false);
  const [guard, setGuard] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<LibraryDto>("/library"));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  // Mientras haya libros "Preparando", se consulta el estado periódicamente.
  const preparing = data?.books.some((b) => b.status === "preparing");
  useEffect(() => {
    if (!preparing) return;
    const id = setInterval(load, 2000);
    return () => clearInterval(id);
  }, [preparing, load]);

  const groups = useMemo(() => (data ? groupLibrary(data.books, { q, categoryId: cat, progress }) : []), [data, q, cat, progress]);
  const onAdShown = useCallback(() => {
    setGuard(true);
    setTimeout(() => setGuard(false), 600);
  }, []);

  async function addSample(key: string) {
    setBusyId(key);
    try {
      await api("/books/sample", { body: { sampleKey: key } });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    } finally {
      setBusyId(null);
    }
  }

  async function retry(b: Book) {
    setBusyId(b.id);
    try {
      await api(`/books/${b.id}/retry`, { method: "POST", body: {} });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(b: Book) {
    if (!window.confirm(t("book.deleteConfirm"))) return;
    setBusyId(b.id);
    try {
      await api(`/books/${b.id}`, { method: "DELETE", body: { confirm: true } });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  const realBooks = data?.books.filter((b) => !b.isSample) ?? [];
  const hasSamples = new Set(data?.books.filter((b) => b.isSample).map((b) => b.title));
  const empty = data && data.books.length === 0;
  const importsLeft = data?.quota.items.imports.remaining ?? Infinity;
  const activeFull = data ? data.quota.activeBooks.used >= data.quota.activeBooks.limit : false;

  return (
    <>
      <Header />
      <main id="contenido" className="page">
        <div className="lib-head">
          <div>
            <h1>{t("lib.title")}</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {t(data?.books.length === 1 ? "lib.countOne" : "lib.count", { n: data?.books.length ?? 0 })}
            </p>
          </div>
          <button className="btn btn-primary" onClick={() => setImportOpen(true)} disabled={!data || importsLeft <= 0 || activeFull}>
            <Icon name="import" />
            {t("lib.import")}
          </button>
        </div>
        {data && (importsLeft <= 0 || activeFull) ? (
          <div style={{ marginTop: 12 }}>
            <Notice>
              {activeFull
                ? t("lib.activeFull", { u: data.quota.activeBooks.used, l: data.quota.activeBooks.limit })
                : t("quota.exhausted", { d: formatDate(data.quota.resetAt, locale) })}
            </Notice>
          </div>
        ) : null}
        {error ? (
          <div style={{ marginTop: 12 }}>
            <Notice kind="error">{error}</Notice>
          </div>
        ) : null}
        {!data && !error ? <p className="muted">{t("common.loading")}</p> : null}

        {empty ? (
          <section className="card stack" style={{ marginTop: 20 }} aria-labelledby="empty-title">
            <h2 id="empty-title">{t("lib.empty.title")}</h2>
            <p style={{ margin: 0 }}>{t("lib.empty.body")}</p>
            <button className="btn btn-primary" onClick={() => setImportOpen(true)}>
              <Icon name="import" />
            {t("lib.import")}
            </button>
            <hr className="divider" />
            <h3>{t("lib.samples")}</h3>
            <p className="small muted" style={{ margin: 0 }}>
              {t("lib.samplesNote")}
            </p>
            <div className="row">
              <button className="btn btn-mint" disabled={busyId !== null} onClick={() => addSample("isla-faros")}>
                La isla de los faros ({t("lib.sampleIslandDesc")})
              </button>
              <button className="btn btn-mint" disabled={busyId !== null} onClick={() => addSample("primer-huerto")}>
                Tu primer huerto ({t("lib.sampleGardenDesc")})
              </button>
            </div>
          </section>
        ) : null}

        {data && !empty ? (
          <>
            <div style={{ marginTop: 18 }}>
              <label className="sr-only" htmlFor="lib-search">
                {t("lib.search")}
              </label>
              <input id="lib-search" type="search" placeholder={t("lib.search")} value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="filters">
                <label className="sr-only" htmlFor="lib-cat">
                  {t("lib.category")}
                </label>
                <select id="lib-cat" value={cat} onChange={(e) => setCat(e.target.value)} style={{ width: "auto", minWidth: 160 }}>
                  <option value="all">
                    {t("lib.category")}: {t("lib.allCategories")}
                  </option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {catName(c)}
                    </option>
                  ))}
                  <option value="none">{t("lib.uncategorized")}</option>
                </select>
                {(["all", "reading", "unstarted", "finished"] as ProgressFilter[]).map((p) => (
                  <button key={p} type="button" className="chip" aria-pressed={progress === p} onClick={() => setProgress(p)}>
                    {t(`lib.progress.${p}` as const)}
                  </button>
                ))}
              </div>
            </div>

            {data.inProgress.length ? (
              <section aria-labelledby="inprogress-title">
                <h2 id="inprogress-title" className="section-title">
                  {t("lib.inProgress")}
                </h2>
                <div className="stack">
                  {data.inProgress.slice(0, 3).map((b) => {
                    const full = data.books.find((x) => x.id === b.id)!;
                    return (
                      <div key={b.id} className="card continue-card">
                        <Cover bookId={b.id} title={b.title} hasCover={full.hasCover} size={64} />
                        <div className="grow stack" style={{ gap: 6 }}>
                          <strong style={{ fontFamily: "var(--serif)", fontSize: "1.15rem" }}>{b.title}</strong>
                          <span className="small" style={{ color: "var(--green)" }}>
                            {t("lib.read", { p: b.percent })}
                          </span>
                          <ProgressBar value={b.percent} label={t("lib.read", { p: b.percent })} />
                        </div>
                        <Link className="btn btn-primary btn-sm" href={`/libro/${b.id}/leer`}>
                          {t("lib.continue")}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Único bloque publicitario: después de «En lectura», separado de importar, portadas y botones. */}
            <AdBanner onShown={onAdShown} />

            <section aria-labelledby="all-title" className={guard ? "guard" : undefined}>
              <h2 id="all-title" className="section-title">
                {t("lib.all")}
              </h2>
              {groups.length === 0 ? <p className="muted">{t("lib.noMatch")}</p> : null}
              {groups.map((g) => {
                const gName = g.categoryId ? catName(data.categories.find((c) => c.id === g.categoryId) ?? { name: g.name }) : catName(null);
                return (
                <section key={g.categoryId ?? "none"} aria-label={`${gName}: ${g.count}`}>
                  <div className="group-head">
                    <h3>{gName}</h3>
                    <span className="badge neutral">{g.count}</span>
                  </div>
                  <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {g.books.map((lb) => {
                      const b = data.books.find((x) => x.id === lb.id)!;
                      return (
                        <li key={b.id} className="card" style={{ padding: 0 }}>
                          {b.status === "ready" ? (
                            <Link href={`/libro/${b.id}`} className="book-tile">
                              <Cover bookId={b.id} title={b.title} hasCover={b.hasCover} size={56} />
                              <span className="meta">
                                <span className="title">{b.title}</span>
                                <span className="small muted">{b.finished ? t("lib.finished") : b.started ? t("lib.read", { p: b.percent }) : t("lib.unstarted")}</span>
                                {b.isSample ? (
                                  <>
                                    {" "}
                                    <span className="badge">{t("lib.sampleBadge")}</span>
                                  </>
                                ) : null}
                              </span>
                            </Link>
                          ) : (
                            <div className="book-tile" style={{ cursor: "default", flexDirection: "column", alignItems: "flex-start" }}>
                              <span className="title">{b.title}</span>
                              {b.status === "preparing" ? (
                                <span className="badge warn" role="status">
                                  {t("lib.preparing")}…
                                </span>
                              ) : (
                                <>
                                  <span className="badge danger">{t("lib.failed")}</span>
                                  <span className="small muted">{st(b.errorMessage, "lib.importFailedGeneric", b.errorCode)}</span>
                                  <span className="row">
                                    {b.retryable ? (
                                      <button className="btn btn-sm" disabled={busyId === b.id} onClick={() => retry(b)}>
                                        {t("lib.retry")}
                                      </button>
                                    ) : null}
                                    <button className="btn btn-sm btn-danger" disabled={busyId === b.id} onClick={() => remove(b)}>
                                      {t("lib.remove")}
                                    </button>
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
                );
              })}
            </section>

            {realBooks.length === 0 && (!hasSamples.has("La isla de los faros") || !hasSamples.has("Tu primer huerto")) ? (
              <section className="card stack" style={{ marginTop: 24 }}>
                <h3>{t("lib.samples")}</h3>
                <div className="row">
                  {!hasSamples.has("La isla de los faros") ? (
                    <button className="btn btn-mint btn-sm" disabled={busyId !== null} onClick={() => addSample("isla-faros")}>
                      La isla de los faros
                    </button>
                  ) : null}
                  {!hasSamples.has("Tu primer huerto") ? (
                    <button className="btn btn-mint btn-sm" disabled={busyId !== null} onClick={() => addSample("primer-huerto")}>
                      Tu primer huerto
                    </button>
                  ) : null}
                </div>
              </section>
            ) : null}

            <p className="small muted" style={{ marginTop: 28 }}>
              {data.quota.items.imports.remaining === null ? null : <>{t("lib.quotaImports", { n: data.quota.items.imports.remaining })} · </>}
              <Link href="/ajustes">{t("settings.quota")}</Link>
            </p>
          </>
        ) : null}
      </main>
      {data ? <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} categories={data.categories} importsLeft={importsLeft} onImported={load} /> : null}
    </>
  );
}
