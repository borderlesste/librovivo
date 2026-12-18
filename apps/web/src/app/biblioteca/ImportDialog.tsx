"use client";
import { useRef, useState } from "react";
import type { CategoryDto } from "@libro-vivo/core/client";
import { api, ApiError, newKey } from "@/lib/api";
import { useCategoryName, useT } from "@/i18n";
import { Notice, Sheet } from "@/components/ui";

export function ImportDialog({
  open,
  onClose,
  categories,
  importsLeft,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  categories: CategoryDto[];
  importsLeft: number;
  onImported: () => void;
}) {
  const t = useT();
  const catName = useCategoryName();
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState("");
  const [newCat, setNewCat] = useState("");
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Una clave por archivo elegido: reintentar la subida no duplica el libro.
  const uploadKey = useRef(newKey());

  function reset() {
    setFile(null);
    setCategory("");
    setNewCat("");
    setRights(false);
    setError(null);
    uploadKey.current = newKey();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      let categoryId = category === "__new__" ? "" : category;
      if (category === "__new__" && newCat.trim()) {
        const c = await api<CategoryDto>("/categories", { body: { name: newCat.trim() } });
        categoryId = c.id;
      }
      const form = new FormData();
      form.set("file", file);
      form.set("rightsConfirmed", String(rights));
      form.set("categoryId", categoryId);
      form.set("uploadKey", uploadKey.current);
      await api("/books", { form });
      reset();
      onImported();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} labelledBy="import-title">
      <h2 id="import-title">{t("import.title")}</h2>
      <p style={{ margin: 0 }}>{t("import.what")}</p>
      <p className="small muted" style={{ margin: 0 }}>
        {t("import.processing")}
      </p>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          {t("import.file")}
          <input
            type="file"
            accept=".epub,.pdf,application/epub+zip,application/pdf"
            required
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              uploadKey.current = newKey();
              setError(null);
            }}
          />
        </label>
        <label className="field">
          {t("import.category")}
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t("lib.uncategorized")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {catName(c)}
              </option>
            ))}
            <option value="__new__">{t("import.newCategory")}</option>
          </select>
        </label>
        {category === "__new__" ? (
          <label className="field">
            {t("import.newCategoryName")}
            <input type="text" maxLength={40} value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          </label>
        ) : null}
        <label className="checkbox">
          <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} required />
          <span>{t("import.rights")}</span>
        </label>
        <p className="small muted" style={{ margin: 0 }}>
          {t("import.left", { n: importsLeft })}
        </p>
        {error ? <Notice kind="error">{error}</Notice> : null}
        <div className="row">
          <button className="btn btn-primary" disabled={busy || !file || !rights}>
            {busy ? t("import.uploading") : t("import.submit")}
          </button>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            {t("import.cancel")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
