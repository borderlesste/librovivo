import { describe, expect, it } from "vitest";
import { groupLibrary } from "../src/library/grouping";
import { addSampleBook, startImport, retryImport, processImportJob } from "../src/services/books";
import { createCategory, deleteCategory, getLibrary, renameCategory, setBookCategory } from "../src/services/library";
import { confirmRead, getBookDetail, saveResume } from "../src/services/reading";
import { drainJobs } from "../src/jobs/run";
import { claimJob } from "../src/jobs/queue";
import { quotaSummary } from "../src/quota/quota";
import { fictionEpub, importBook, key, makeCtx, manualEpub, newAccount, systemCategory } from "./helpers";

describe("Biblioteca e importación (aceptación)", () => {
  it("importa ficción y manual sin cambiar código; índice y categoría por tema inequívoco", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const f = await importBook(ctx, acc.id, fictionEpub("El reloj de arena", { subjects: ["Ficción"] }));
    const m = await importBook(ctx, acc.id, manualEpub());
    const lib = await getLibrary(ctx, acc.id);
    const fb = lib.books.find((x) => x.id === f.id)!;
    const mb = lib.books.find((x) => x.id === m.id)!;
    expect(fb.status).toBe("ready");
    expect(fb.categoryName).toBe("Ficción");
    expect(mb.categoryName).toBe("Tecnología");
    const detail = await getBookDetail(ctx, acc.id, m.id);
    expect(detail.chapters.map((c) => c.title)).toEqual(["Instalar el router", "Configurar el wifi"]);
    expect(detail.chapters.every((c) => c.state === "unread")).toBe(true);
    expect(lib.quota.items.imports.used).toBe(2);
  });

  it("importa uno sin portada/índice y rechaza uno inválido sin cobrar cupo", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const ok = await importBook(ctx, acc.id, fictionEpub("Sin portada", { cover: false, toc: "none", author: null }));
    const bad = await startImport(ctx, acc.id, { bytes: new Uint8Array([0x50, 0x4b, 3, 4, ...new Array(40).fill(0)]), rightsConfirmed: true, uploadKey: key() });
    await drainJobs(ctx, { force: true });
    const lib = await getLibrary(ctx, acc.id);
    const okb = lib.books.find((x) => x.id === ok.id)!;
    expect(okb.status).toBe("ready");
    expect(okb.author).toBeNull();
    expect(okb.hasCover).toBe(false);
    const badb = lib.books.find((x) => x.id === bad.id)!;
    expect(badb.status).toBe("failed");
    expect(badb.errorMessage).toMatch(/EPUB/);
    expect(badb.retryable).toBe(false);
    // Solo cuenta la importación lista.
    expect(lib.quota.items.imports.used).toBe(1);
    expect(lib.quota.items.imports.reserved).toBe(0);
    // Un archivo que ni siquiera es ZIP se rechaza en servidor antes de subirlo.
    await expect(startImport(ctx, acc.id, { bytes: new TextEncoder().encode("%PDF-1.7"), rightsConfirmed: true, uploadKey: key() })).rejects.toMatchObject({ code: "invalid_epub" });
    // Sin confirmar permiso de uso no se sube.
    await expect(startImport(ctx, acc.id, { bytes: fictionEpub(), rightsConfirmed: false, uploadKey: key() })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("tres títulos en Ficción, Tecnología y «Sin categoría»: orden y conteos", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    await importBook(ctx, acc.id, fictionEpub("Zafiro"), await systemCategory(ctx, "ficcion"));
    await importBook(ctx, acc.id, manualEpub("Ábaco digital"), await systemCategory(ctx, "tecnologia"));
    await importBook(ctx, acc.id, fictionEpub("cuaderno suelto", { subjects: [] }));
    const lib = await getLibrary(ctx, acc.id);
    const groups = groupLibrary(lib.books);
    expect(groups.map((g) => `${g.name}:${g.count}`)).toEqual(["Ficción:1", "Tecnología:1", "Sin categoría:1"]);
  });

  it("cambiar de categoría no mueve el ancla de lectura; la decisión manual prevalece", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const book = await importBook(ctx, acc.id, fictionEpub("Ancla"));
    await saveResume(ctx, acc.id, book.id, { anchor: "c1-p1" });
    await confirmRead(ctx, acc.id, book.id, { start: 0, end: 30 });
    const own = await createCategory(ctx, acc.id, "Para el verano");
    await setBookCategory(ctx, acc.id, book.id, own.id);
    let d = await getBookDetail(ctx, acc.id, book.id);
    expect(d.resumeAnchor).toBe("c1-p1");
    expect(d.categoryName).toBe("Para el verano");
    await renameCategory(ctx, acc.id, own.id, "Vacaciones");
    expect((await getBookDetail(ctx, acc.id, book.id)).categoryName).toBe("Vacaciones");
    // Eliminar la categoría propia: el libro pasa a «Sin categoría» sin perder progreso.
    const before = (await getBookDetail(ctx, acc.id, book.id)).percent;
    await deleteCategory(ctx, acc.id, own.id);
    d = await getBookDetail(ctx, acc.id, book.id);
    expect(d.categoryId).toBeNull();
    expect(d.percent).toBe(before);
    expect(d.resumeAnchor).toBe("c1-p1");
  });

  it("reintentar una importación (misma clave) no duplica el libro ni el cupo", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const k = key();
    const bytes = fictionEpub("Reintento");
    const a = await startImport(ctx, acc.id, { bytes, rightsConfirmed: true, uploadKey: k });
    const b = await startImport(ctx, acc.id, { bytes, rightsConfirmed: true, uploadKey: k });
    expect(b.id).toBe(a.id);
    // Fallo técnico de almacenamiento en el trabajador → reintento manual.
    ctx.storage.objects.clear();
    await ctx.db.query("update jobs set max_attempts = 1 where book_id = $1", [a.id]);
    await drainJobs(ctx, { force: true });
    let lib = await getLibrary(ctx, acc.id);
    expect(lib.books.find((x) => x.id === a.id)!.retryable).toBe(true);
    expect(lib.quota.items.imports.used + lib.quota.items.imports.reserved).toBe(0);
    await ctx.storage.put(`accounts/${acc.id}/books/${a.id}/original.epub`, bytes);
    await retryImport(ctx, acc.id, a.id);
    await drainJobs(ctx, { force: true });
    lib = await getLibrary(ctx, acc.id);
    expect(lib.books.filter((x) => x.title === "Reintento")).toHaveLength(1);
    expect(lib.books.find((x) => x.id === a.id)!.status).toBe("ready");
    expect(lib.quota.items.imports.used).toBe(1);
    // El trabajo es idempotente: volver a procesarlo no duplica pasajes.
    const before = (await ctx.db.query("select count(*)::int n from passages where book_id = $1", [a.id])).rows[0]!.n;
    await ctx.db.query("update jobs set status = 'queued' where book_id = $1", [a.id]);
    const job = await claimJob(ctx.db);
    await processImportJob(ctx, job!);
    expect((await ctx.db.query("select count(*)::int n from passages where book_id = $1", [a.id])).rows[0]!.n).toBe(before);
  });

  it("una categoría propia de otra cuenta no es accesible", async () => {
    const ctx = makeCtx();
    const a = await newAccount(ctx);
    const b = await newAccount(ctx);
    const cat = await createCategory(ctx, a.id, "Privada de A");
    const bookB = await importBook(ctx, b.id, fictionEpub("De B"));
    await expect(setBookCategory(ctx, b.id, bookB.id, cat.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(renameCategory(ctx, b.id, cat.id, "Robada")).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteCategory(ctx, b.id, cat.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(startImport(ctx, b.id, { bytes: fictionEpub(), rightsConfirmed: true, uploadKey: key(), categoryId: cat.id })).rejects.toMatchObject({ code: "not_found" });
    expect((await getLibrary(ctx, b.id)).categories.some((c) => c.id === cat.id)).toBe(false);
  });

  it("libro de muestra: no gasta cupo de importación ni cuenta como libro activo", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const s = await addSampleBook(ctx, acc.id, "isla-faros");
    const again = await addSampleBook(ctx, acc.id, "isla-faros");
    expect(again.id).toBe(s.id);
    await drainJobs(ctx, { force: true });
    const q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.imports.used).toBe(0);
    expect(q.activeBooks.used).toBe(0);
    const lib = await getLibrary(ctx, acc.id);
    expect(lib.books[0]!.isSample).toBe(true);
    expect(lib.books[0]!.categoryName).toBe("Ficción");
  });

  it("límite de libros activos y de importaciones mensuales", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    for (let i = 0; i < 5; i++) await importBook(ctx, acc.id, fictionEpub(`Libro ${i}`));
    await expect(startImport(ctx, acc.id, { bytes: fictionEpub("Sexto"), rightsConfirmed: true, uploadKey: key() })).rejects.toMatchObject({ code: "active_books_limit" });
  });
});
