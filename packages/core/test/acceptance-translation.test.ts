import { afterEach, describe, expect, it } from "vitest";
import { setTextAiForTests } from "../src/ai";
import { setConfigForTests } from "../src/config";
import { drainJobs } from "../src/jobs/run";
import { quotaSummary } from "../src/quota/quota";
import { addSampleBook, deleteBook } from "../src/services/books";
import { getBookDetail, getChapterContent, saveResume, setBookLanguage, setViewLang } from "../src/services/reading";
import {
  cancelTranslation,
  estimateTranslation,
  getTranslation,
  reportTranslation,
  requestTranslation,
  upsertGlossary,
} from "../src/services/translation";
import { buildEpub } from "../src/samples/build";
import { ExtractiveDouble, importBook, makeCtx, newAccount } from "./helpers";

afterEach(() => {
  setTextAiForTests(undefined);
  setConfigForTests({});
});

describe("Traducción por capítulo (aceptación, sección 6)", () => {
  it("EN→ES y PT-BR→ES con los EPUB de demostración; el original se conserva y cada pasaje mantiene su ancla", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const isla = await addSampleBook(ctx, acc.id, "isla-faros");
    const huerto = await addSampleBook(ctx, acc.id, "primer-huerto");
    await drainJobs(ctx, { force: true });

    const t1 = await requestTranslation(ctx, acc.id, isla.id, { chapterIdx: 1, targetLang: "es" });
    const t2 = await requestTranslation(ctx, acc.id, huerto.id, { chapterIdx: 0, targetLang: "es" });
    await drainJobs(ctx, { force: true });
    expect((await getTranslation(ctx, acc.id, t1.id)).status).toBe("available");
    expect((await getTranslation(ctx, acc.id, t2.id)).status).toBe("available");

    const c = await getChapterContent(ctx, acc.id, isla.id, 1, "es");
    const p = c.passages.find((x) => x.anchor === "c1-p3")!;
    expect(p.text).toBe("Mara climbed the lighthouse to light it and guide the boat back to the harbour.");
    expect(p.translated).toEqual({ text: "Mara subió al faro para encenderlo y guiar al barco de vuelta al puerto.", status: "ok" });
    const h = await getChapterContent(ctx, acc.id, huerto.id, 0, "es");
    expect(h.passages.find((x) => x.anchor === "c0-p2")!.translated!.text).toBe("Un huerto necesita al menos 6 horas de sol directo al día.");
    // Sin pedir traducción, la vista Original no trae capa traducida.
    expect((await getChapterContent(ctx, acc.id, isla.id, 1)).translation).toBeNull();
  });

  it("selección incoherente o par no disponible: se explica el límite y se mantiene el original", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const s = await addSampleBook(ctx, acc.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    await expect(requestTranslation(ctx, acc.id, s.id, { chapterIdx: 0, targetLang: "en" })).rejects.toMatchObject({ code: "pair_unsupported" });
    await expect(requestTranslation(ctx, acc.id, s.id, { chapterIdx: 0, targetLang: "fr" })).rejects.toMatchObject({ code: "pair_unsupported" });
    expect((await estimateTranslation(ctx, acc.id, s.id, 0, "fr")).supported).toBe(false);
  });

  it("dos idiomas en un mismo EPUB: el usuario corrige el idioma de origen y cambian los pares disponibles", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const mixed = buildEpub({
      title: "Bilingüe",
      chapters: [
        { title: "Uno", blocks: [{ kind: "p", text: "The keeper climbed the stairs and the light was on for the boats that came back to the harbour at night with the fishermen." }] },
        { title: "Dos", blocks: [{ kind: "p", text: "El farero subió la escalera y la luz estaba encendida para los barcos que volvían al puerto por la noche con los pescadores." }] },
      ],
    });
    const book = await importBook(ctx, acc.id, mixed);
    const d = await getBookDetail(ctx, acc.id, book.id);
    expect(d.languageSource === "detected" || d.language === null).toBe(true);
    await setBookLanguage(ctx, acc.id, book.id, "es");
    const d2 = await getBookDetail(ctx, acc.id, book.id);
    expect(d2.language).toBe("es");
    expect(d2.languageSource).toBe("user");
    expect(d2.translationTargets).toContain("en");
    expect(d2.translationTargets).not.toContain("es");
  });

  it("proveedor real (doble): estima antes, reserva y liquida solo lo útil; párrafos faltantes → parcial y etiquetados", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const book = await importBook(
      ctx,
      acc.id,
      buildEpub({
        title: "Notas",
        language: "en",
        chapters: [
          {
            title: "One",
            blocks: [
              { kind: "h", text: "One" },
              { kind: "p", text: "Ana bought 3 apples at the market on 12 May." },
              { kind: "p", text: "She did not want to go back home early." },
              { kind: "p", text: "The market closed at 6 in the evening." },
            ],
          },
        ],
      }),
    );
    const est = await estimateTranslation(ctx, acc.id, book.id, 0, "es");
    expect(est.supported).toBe(true);
    expect(est.words).toBeGreaterThan(20);
    expect(est.fits).toBe(true);
    const content = await getChapterContent(ctx, acc.id, book.id, 0);
    double.translateDrop.add(content.passages[2]!.id);
    const t = await requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es" });
    expect((await quotaSummary(ctx.db, acc.id)).items.translation_words.reserved).toBe(est.words);
    await drainJobs(ctx, { force: true });
    const done = await getTranslation(ctx, acc.id, t.id);
    expect(done.status).toBe("partial");
    expect(done.partial).toBe(true);
    const q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.translation_words.reserved).toBe(0);
    expect(q.items.translation_words.used).toBe(done.wordsUsed);
    expect(done.wordsUsed).toBeLessThan(est.words);
    const view = await getChapterContent(ctx, acc.id, book.id, 0, "es");
    expect(view.passages[2]!.translated).toEqual({ text: null, status: "failed" });
    expect(view.passages[1]!.translated!.text).toContain("12 May");
    // Reabrir la misma traducción no genera ni cobra otra vez.
    const calls = double.calls.length;
    const again = await requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es" });
    expect(again.id).toBe(t.id);
    expect(double.calls.length).toBe(calls);
    expect((await quotaSummary(ctx.db, acc.id)).items.translation_words.used).toBe(done.wordsUsed);
    // Reporte de mala traducción.
    await reportTranslation(ctx, acc.id, t.id, view.passages[1]!.id, "cifras");
  });

  it("cifras alteradas por el modelo: el pasaje queda en original; con glosario se exige el término", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    double.breakNumbers = true;
    setTextAiForTests(double, { realBooks: true });
    const book = await importBook(ctx, acc.id, buildEpub({ title: "Cifras", language: "en", chapters: [{ title: "x", blocks: [{ kind: "p", text: "It took 14 months and 3,200 stones." }] }] }));
    await upsertGlossary(ctx, acc.id, book.id, "es", "stones", "piedras");
    const t = await requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es" });
    await drainJobs(ctx, { force: true });
    const r = await getTranslation(ctx, acc.id, t.id);
    expect(r.status).toBe("error");
    expect((await quotaSummary(ctx.db, acc.id)).items.translation_words.used).toBe(0);
  });

  it("si no cabe en el cupo se propone un tramo y se etiqueta como parcial", async () => {
    setConfigForTests({ AI_MONTHLY_LIMITS: "true", QUOTA_TRANSLATION_WORDS_PER_MONTH: "12" });
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    setTextAiForTests(new ExtractiveDouble(), { realBooks: true });
    const book = await importBook(
      ctx,
      acc.id,
      buildEpub({
        title: "Largo",
        language: "en",
        chapters: [{ title: "x", blocks: [{ kind: "p", text: "One two three four five." }, { kind: "p", text: "Six seven eight nine ten." }, { kind: "p", text: "Eleven twelve thirteen fourteen fifteen." }] }],
      }),
    );
    const est = await estimateTranslation(ctx, acc.id, book.id, 0, "es");
    expect(est.fits).toBe(false);
    expect(est.suggestedRange).toEqual({ start: 0, end: 1, words: 10 });
    await expect(requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es" })).rejects.toMatchObject({ code: "quota_exceeded" });
    const t = await requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es", range: { start: 0, end: 1 } });
    await drainJobs(ctx, { force: true });
    const r = await getTranslation(ctx, acc.id, t.id);
    expect(r.status).toBe("available");
    expect(r.partial).toBe(true);
  });

  it("pausa/cancelación y reintento tras fallo del proveedor sin doble cupo", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const book = await importBook(ctx, acc.id, buildEpub({ title: "Pausa", language: "en", chapters: [{ title: "x", blocks: [{ kind: "p", text: "A short line to translate here." }] }] }));
    const t = await requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es" });
    await cancelTranslation(ctx, acc.id, t.id);
    expect((await quotaSummary(ctx.db, acc.id)).items.translation_words.reserved).toBe(0);
    await drainJobs(ctx, { force: true });
    const t2 = await requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es" });
    expect(t2.id).not.toBe(t.id);
    double.failNext = 1;
    await drainJobs(ctx, { force: true });
    expect((await getTranslation(ctx, acc.id, t2.id)).status).toBe("available");
    const q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.translation_words.used).toBe(6);
    expect(q.items.translation_words.reserved).toBe(0);
  });

  it("cambiar de idioma no pierde la posición ni duplica progreso; un error no desbloquea capítulos", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const s = await addSampleBook(ctx, acc.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    await saveResume(ctx, acc.id, s.id, { anchor: "c1-p3" });
    await setViewLang(ctx, acc.id, s.id, "es");
    await setViewLang(ctx, acc.id, s.id, null);
    await setViewLang(ctx, acc.id, s.id, "es");
    const d = await getBookDetail(ctx, acc.id, s.id);
    expect(d.resumeAnchor).toBe("c1-p3");
    expect(d.viewLang).toBe("es");
    expect(d.percent).toBe(0);
    // Traducción de un capítulo futuro: no cambia el estado de lectura.
    await requestTranslation(ctx, acc.id, s.id, { chapterIdx: 3, targetLang: "es" });
    await drainJobs(ctx, { force: true });
    expect((await getBookDetail(ctx, acc.id, s.id)).chapters[3]!.state).toBe("unread");
  });

  it("dos cuentas aisladas: caché privada por cuenta; libro borrado durante la cola", async () => {
    const ctx = makeCtx();
    const a = await newAccount(ctx);
    const b = await newAccount(ctx);
    const sa = await addSampleBook(ctx, a.id, "isla-faros");
    const sb = await addSampleBook(ctx, b.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    const ta = await requestTranslation(ctx, a.id, sa.id, { chapterIdx: 0, targetLang: "es" });
    const tb = await requestTranslation(ctx, b.id, sb.id, { chapterIdx: 0, targetLang: "es" });
    expect(tb.id).not.toBe(ta.id);
    await expect(getTranslation(ctx, b.id, ta.id)).rejects.toMatchObject({ code: "not_found" });
    await drainJobs(ctx, { force: true });

    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const own = await importBook(ctx, a.id, buildEpub({ title: "Borrar en cola", language: "en", chapters: [{ title: "x", blocks: [{ kind: "p", text: "Some words to translate." }] }] }));
    const t = await requestTranslation(ctx, a.id, own.id, { chapterIdx: 0, targetLang: "es" });
    await deleteBook(ctx, a.id, own.id, true);
    await drainJobs(ctx, { force: true });
    expect(double.calls.filter((c) => c.op === "translate")).toHaveLength(0);
    const q = await quotaSummary(ctx.db, a.id);
    expect(q.items.translation_words.reserved).toBe(0);
    expect(q.items.translation_words.used).toBe(0);
    expect((await ctx.db.query("select count(*)::int n from translations where id = $1", [t.id])).rows[0]!.n).toBe(0);
  });
});
