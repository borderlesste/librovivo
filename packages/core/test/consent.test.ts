import { afterEach, describe, expect, it } from "vitest";
import { setTextAiForTests } from "../src/ai";
import { setConfigForTests } from "../src/config";
import { drainJobs } from "../src/jobs/run";
import { quotaSummary } from "../src/quota/quota";
import { getOrCreateActivity } from "../src/services/activities";
import { ask, getConversation } from "../src/services/chat";
import { getAiConsent, giveAiConsent, revokeAiConsent } from "../src/services/consent";
import { confirmRead, getChapterContent } from "../src/services/reading";
import { estimateTranslation, getTranslation, requestTranslation } from "../src/services/translation";
import { addSampleBook } from "../src/services/books";
import { buildEpub } from "../src/samples/build";
import { ExtractiveDouble, fictionEpub, importBook, key, makeCtx, newAccount } from "./helpers";

afterEach(() => {
  setTextAiForTests(undefined);
  setConfigForTests({});
});

describe("Consentimiento de IA para libros propios (sección 8 revisada)", () => {
  it("sin aceptar, nada del libro sale hacia la IA; aceptar exige confirmar 13+ años", async () => {
    setConfigForTests({ AI_TEXT_PROVIDER: "freeai", AI_REAL_BOOKS_ENABLED: "true", FREEAI_API_KEY: "fai_clave_de_prueba_123", FREEAI_TEXT_MODEL: "auto/coding:free", FREEAI_ALLOW_AUTO_ROUTE: "true" });
    const ctx = makeCtx();
    const acc = await newAccount(ctx, { noAiConsent: true });
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const book = await importBook(ctx, acc.id, fictionEpub("Consentimiento"));
    const ch = await getChapterContent(ctx, acc.id, book.id, 0);
    for (const p of ch.passages) await confirmRead(ctx, acc.id, book.id, { start: p.start, end: p.end });

    const c0 = await getAiConsent(ctx, acc.id);
    expect(c0).toMatchObject({ required: true, given: false, provider: "freeai", routing: "auto" });
    expect(c0.points.join(" ")).toMatch(/FreeAI/);
    expect((await getConversation(ctx, acc.id, book.id)).ai).toMatchObject({ available: false, needsConsent: true });
    await expect(ask(ctx, acc.id, book.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key() })).rejects.toMatchObject({ code: "ai_consent_required" });
    expect((await estimateTranslation(ctx, acc.id, book.id, 0, "en")).aiNeedsConsent).toBe(true);
    expect((await getOrCreateActivity(ctx, acc.id, book.id, 0)).needsConsent).toBe(true);
    expect(double.calls).toHaveLength(0);
    expect((await quotaSummary(ctx.db, acc.id)).items.questions.used).toBe(0);

    await expect(giveAiConsent(ctx, acc.id, { accepted: true, ageConfirmed: false })).rejects.toThrow(/13 años/);
    await expect(giveAiConsent(ctx, acc.id, { accepted: false, ageConfirmed: true })).rejects.toThrow(/aceptar/);
    const c1 = await giveAiConsent(ctx, acc.id, { accepted: true, ageConfirmed: true });
    expect(c1.given).toBe(true);
    const r = await ask(ctx, acc.id, book.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key() });
    expect(r.status).toBe("ok");
    expect(double.calls).toHaveLength(1);
  });

  it("retirarlo corta los envíos, incluso lo que estaba en cola; los libros de muestra no lo necesitan", async () => {
    setConfigForTests({ AI_TEXT_PROVIDER: "freeai", AI_REAL_BOOKS_ENABLED: "true", FREEAI_API_KEY: "fai_clave_de_prueba_123", FREEAI_TEXT_MODEL: "auto/coding:free", FREEAI_ALLOW_AUTO_ROUTE: "true" });
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const book = await importBook(ctx, acc.id, buildEpub({ title: "Cola", language: "en", chapters: [{ title: "x", blocks: [{ kind: "p", text: "Some words to translate here." }] }] }));
    const t = await requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es" });
    expect((await quotaSummary(ctx.db, acc.id)).items.translation_words.reserved).toBeGreaterThan(0);
    await revokeAiConsent(ctx, acc.id);
    await drainJobs(ctx, { force: true });
    expect(double.calls.filter((c) => c.op === "translate")).toHaveLength(0);
    expect((await getTranslation(ctx, acc.id, t.id)).status).toBe("error");
    const q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.translation_words.reserved).toBe(0);
    expect(q.items.translation_words.used).toBe(0);
    await expect(requestTranslation(ctx, acc.id, book.id, { chapterIdx: 0, targetLang: "es" })).rejects.toMatchObject({ code: "ai_consent_required" });

    // Libro de muestra: material ficticio, sin consentimiento necesario.
    const s = await addSampleBook(ctx, acc.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    expect((await getConversation(ctx, acc.id, s.id)).ai.available).toBe(true);
  });

  it("si cambia el aviso (nueva versión), se vuelve a pedir", async () => {
    setConfigForTests({ AI_TEXT_PROVIDER: "freeai", AI_REAL_BOOKS_ENABLED: "true", FREEAI_API_KEY: "fai_clave_de_prueba_123", FREEAI_TEXT_MODEL: "auto/coding:free", FREEAI_ALLOW_AUTO_ROUTE: "true" });
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    expect((await getAiConsent(ctx, acc.id)).given).toBe(true);
    setConfigForTests({ AI_TEXT_PROVIDER: "freeai", AI_REAL_BOOKS_ENABLED: "true", FREEAI_API_KEY: "fai_clave_de_prueba_123", FREEAI_TEXT_MODEL: "auto/coding:free", FREEAI_ALLOW_AUTO_ROUTE: "true", AI_CONSENT_VERSION: "2027-02-01" });
    expect((await getAiConsent(ctx, acc.id)).given).toBe(false);
  });
});
