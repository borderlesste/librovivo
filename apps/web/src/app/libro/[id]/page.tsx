"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { BookDetailDto, CategoryDto, LibraryDto } from "@libro-vivo/core/client";
import { api, ApiError } from "@/lib/api";
import { useCategoryName, useT } from "@/i18n";
import { Cover, Header, Notice, ProgressBar, Sheet } from "@/components/ui";
import { Icon } from "@/components/Icon";

export default function BookPage() {
  const t = useT();
  const catName = useCategoryName();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<BookDetailDto | null>(null);
  const [cats, setCats] = useState<CategoryDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [newCat, setNewCat] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [b, lib] = await Promise.all([api<BookDetailDto>(`/books/${id}`), api<LibraryDto>("/library")]);
      setBook(b);
      setCats(lib.categories);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }, [id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeCategory(value: string) {
    try {
      let categoryId: string | null = value || null;
      if (value === "__new__") {
        const name = newCat.trim() || window.prompt(t("import.newCategoryName"))?.trim();
        if (!name) return;
        const c = await api<CategoryDto>("/categories", { body: { name } });
        categoryId = c.id;
        setNewCat("");
      }
      await api(`/books/${id}/category`, { method: "PATCH", body: { categoryId } });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    }
  }

  /** Tocar un capítulo cambia la posición de navegación, pero no confirma nada como leído. */
  async function openChapter(idx: number) {
    router.push(`/libro/${id}/leer?capitulo=${idx}`);
  }

  async function doDelete() {
    setBusy(true);
    try {
      await api(`/books/${id}`, { method: "DELETE", body: { confirm: true } });
      router.replace("/biblioteca");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
      setBusy(false);
    }
  }

  if (error && !book) {
    return (
      <>
        <Header back="/biblioteca" />
        <main id="contenido" className="page">
          <Notice kind="error">{error}</Notice>
        </main>
      </>
    );
  }
  if (!book) {
    return (
      <>
        <Header back="/biblioteca" />
        <main id="contenido" className="page">
          <p className="muted">{t("common.loading")}</p>
        </main>
      </>
    );
  }

  const stateLabel = { unread: t("book.ch.unread"), reading: t("book.ch.reading"), read: t("book.ch.read") };
  const started = !!book.resumeAnchor || book.percent > 0;

  return (
    <>
      <Header back="/biblioteca" />
      <main id="contenido" className="page stack">
        <div className="detail-head">
          <Cover bookId={book.id} title={book.title} hasCover={book.hasCover} size={110} />
          <div className="stack" style={{ gap: 6, minWidth: 0 }}>
            <h1 style={{ fontSize: "1.7rem" }}>{book.title}</h1>
            {book.author ? <span className="muted">{book.author}</span> : null}
            {book.isSample ? <span className="badge">{t("lib.sampleBadge")} · {t("book.sampleFictional")}</span> : null}
            <span className="small" style={{ color: "var(--green)" }}>
              {t("lib.read", { p: book.percent })}
            </span>
            <ProgressBar value={book.percent} label={t("lib.read", { p: book.percent })} />
          </div>
        </div>
        {book.finished ? <Notice kind="info">{t("book.finished")}</Notice> : book.reachedEnd ? <Notice>{t("book.reachedEnd")}</Notice> : null}
        {error ? <Notice kind="error">{error}</Notice> : null}
        <Link className="btn btn-primary btn-block" href={`/libro/${book.id}/leer`}>
          <Icon name="book" />
          {started ? t("book.continue") : t("book.start")}
        </Link>
        <Link className="btn btn-block" href={`/libro/${book.id}/conversacion`}>
          <Icon name="chat" />
          {t("book.talk")}
        </Link>

        <div className="card stack">
          <label className="field">
            {t("book.category")}
            <select value={book.categoryId ?? ""} onChange={(e) => changeCategory(e.target.value)}>
              <option value="">{t("lib.uncategorized")}</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {catName(c)}
                </option>
              ))}
              <option value="__new__">{t("import.newCategory")}</option>
            </select>
          </label>
          <div className="small muted">
            {t("book.language")}: {book.languageName ?? "—"}{" "}
            {book.languageSource === "detected" ? t("tr.detected") : book.languageSource === "user" ? t("tr.byUser") : ""}
          </div>
        </div>

        <section className="card" aria-labelledby="toc-title">
          <h2 id="toc-title" style={{ marginBottom: 6 }}>
            {t("book.index")}
          </h2>
          <ol className="toc">
            {book.chapters.map((c) => (
              <li key={c.idx}>
                <button type="button" onClick={() => openChapter(c.idx)}>
                  <span>{c.title}</span>
                  <span className={`badge ${c.state === "read" ? "" : c.state === "reading" ? "warn" : "neutral"}`}>{stateLabel[c.state]}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
          <Icon name="trash" />
          {t("book.delete")}
        </button>
        <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} labelledBy="del-title">
          <h2 id="del-title">{t("book.delete")}</h2>
          <p style={{ margin: 0 }}>{t("book.deleteConfirm")}</p>
          <div className="row">
            <button className="btn btn-danger" onClick={doDelete} disabled={busy}>
              {t("book.deleteYes")}
            </button>
            <button className="btn" onClick={() => setConfirmDelete(false)} disabled={busy}>
              {t("common.cancel")}
            </button>
          </div>
        </Sheet>
      </main>
    </>
  );
}
