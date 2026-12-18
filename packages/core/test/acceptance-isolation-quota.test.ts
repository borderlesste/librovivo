import { afterEach, describe, expect, it } from "vitest";
import { setTextAiForTests } from "../src/ai";
import { getOrCreateActivity, answerActivity, skipActivity } from "../src/services/activities";
import { addSampleBook, deleteBook, startImport } from "../src/services/books";
import { ask, getConversation } from "../src/services/chat";
import { getCover, getLibrary } from "../src/services/library";
import { confirmRead, getBookDetail, getChapterContent, locatePassage, saveResume } from "../src/services/reading";
import { requestTranslation, getTranslation } from "../src/services/translation";
import { transcribeQuestion } from "../src/services/voice";
import { adDecision, setAudience } from "../src/services/ads";
import { drainJobs } from "../src/jobs/run";
import { quotaSummary, reserveQuota } from "../src/quota/quota";
import { setConfigForTests } from "../src/config";
import type { Ctx } from "../src/services/context";
import { ExtractiveDouble, fictionEpub, importBook, key, makeCtx, newAccount } from "./helpers";

async function readChapter(ctx: Ctx, accountId: string, bookId: string, idx: number) {
  const c = await getChapterContent(ctx, accountId, bookId, idx);
  for (const p of c.passages) await confirmRead(ctx, accountId, bookId, { start: p.start, end: p.end });
}

afterEach(() => {
  setTextAiForTests(undefined);
  setConfigForTests({});
});

describe("Aislamiento entre cuentas (aceptación)", () => {
  it("otro usuario no accede a libro, archivos, pasajes, conversaciones, actividades ni traducciones", async () => {
    const ctx = makeCtx();
    const a = await newAccount(ctx);
    const b = await newAccount(ctx);
    const book = await addSampleBook(ctx, a.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    await readChapter(ctx, a.id, book.id, 0);
    const msg = await ask(ctx, a.id, book.id, { question: "¿Cuántos escalones subía Tomás?", requestKey: key() });
    const act = await getOrCreateActivity(ctx, a.id, book.id, 0);
    const tr = await requestTranslation(ctx, a.id, book.id, { chapterIdx: 0, targetLang: "es" });
    const passageId = msg.citations[0]!.passageId;

    const denied: Array<() => Promise<unknown>> = [
      () => getBookDetail(ctx, b.id, book.id),
      () => getChapterContent(ctx, b.id, book.id, 0),
      () => getCover(ctx, b.id, book.id),
      () => getConversation(ctx, b.id, book.id),
      () => ask(ctx, b.id, book.id, { question: "¿Qué pasa?", requestKey: key() }),
      () => locatePassage(ctx, b.id, book.id, passageId),
      () => saveResume(ctx, b.id, book.id, { anchor: "c0-p1" }),
      () => confirmRead(ctx, b.id, book.id, { start: 0, end: 10 }),
      () => getOrCreateActivity(ctx, b.id, book.id, 0),
      () => answerActivity(ctx, b.id, act.id!, "q1", 0),
      () => getTranslation(ctx, b.id, tr.id),
      () => deleteBook(ctx, b.id, book.id, true),
    ];
    for (const f of denied) await expect(f()).rejects.toMatchObject({ code: "not_found" });
    expect((await getLibrary(ctx, b.id)).books).toHaveLength(0);
  });
});

describe("Eliminar libro (aceptación)", () => {
  it("retira el acceso enseguida y purga después; reintenta ante fallo transitorio de almacenamiento", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const book = await importBook(ctx, acc.id, fictionEpub("Para borrar"));
    await readChapter(ctx, acc.id, book.id, 0);
    await ask(ctx, acc.id, book.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key() });
    const usedBefore = (await quotaSummary(ctx.db, acc.id)).items;

    await expect(deleteBook(ctx, acc.id, book.id, false)).rejects.toMatchObject({ code: "invalid_input" });
    ctx.storage.failDeletes = 2;
    await deleteBook(ctx, acc.id, book.id, true);
    // Acceso retirado de inmediato.
    await expect(getBookDetail(ctx, acc.id, book.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await getLibrary(ctx, acc.id)).books).toHaveLength(0);

    await drainJobs(ctx, { max: 1, force: true });
    let row = (await ctx.db.query("select purge_status from books where id = $1", [book.id])).rows[0]!;
    expect(row.purge_status).toBe("pending");
    await drainJobs(ctx, { force: true });
    row = (await ctx.db.query("select purge_status, title, file_key from books where id = $1", [book.id])).rows[0]!;
    expect(row).toMatchObject({ purge_status: "done", title: null, file_key: null });
    expect([...ctx.storage.objects.keys()].some((k) => k.includes(book.id))).toBe(false);
    for (const t of ["passages", "chapters", "conversations", "activities", "translations", "reading_state"]) {
      expect((await ctx.db.query(`select count(*)::int n from ${t} where book_id = $1`, [book.id])).rows[0]!.n).toBe(0);
    }
    // El borrado no reinicia el cupo mensual usado.
    const after = (await quotaSummary(ctx.db, acc.id)).items;
    expect(after.imports.used).toBe(usedBefore.imports.used);
    expect(after.questions.used).toBe(usedBefore.questions.used);
  });
});

describe("Acceso gratuito y cupos (aceptación)", () => {
  it("se puede registrar, importar y leer sin pago; agotar el cupo solo frena la generación nueva", async () => {
    setConfigForTests({ AI_MONTHLY_LIMITS: "true", QUOTA_QUESTIONS_PER_MONTH: "1" });
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const book = await importBook(ctx, acc.id, fictionEpub("Gratis"));
    await readChapter(ctx, acc.id, book.id, 0);
    const first = await ask(ctx, acc.id, book.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key() });
    expect(first.status).toBe("ok");
    await expect(ask(ctx, acc.id, book.id, { question: "¿Qué fecha tenía grabada el reloj?", requestKey: key() })).rejects.toMatchObject({
      code: "quota_exceeded",
      details: { resource: "questions" },
    });
    // Lectura, progreso, respuestas guardadas y biblioteca siguen disponibles.
    expect((await getChapterContent(ctx, acc.id, book.id, 1)).passages.length).toBeGreaterThan(0);
    expect((await getConversation(ctx, acc.id, book.id)).messages).toHaveLength(2);
    expect((await getBookDetail(ctx, acc.id, book.id)).chapters[0]!.state).toBe("read");
  });

  it("reinicio mensual (UTC) y dos pestañas sobre la última unidad", async () => {
    setConfigForTests({ AI_MONTHLY_LIMITS: "true", QUOTA_QUESTIONS_PER_MONTH: "2" });
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const dec = new Date("2026-12-20T12:00:00Z");
    await reserveQuota(ctx.db, acc.id, "questions", 1, `t:${key()}`, { now: dec });
    // Dos pestañas a la vez sobre la última unidad: solo una gana.
    const results = await Promise.allSettled([
      reserveQuota(ctx.db, acc.id, "questions", 1, `t:${key()}`, { now: dec }),
      reserveQuota(ctx.db, acc.id, "questions", 1, `t:${key()}`, { now: dec }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    // Enero: cupo nuevo.
    const jan = new Date("2027-01-01T00:00:01Z");
    await expect(reserveQuota(ctx.db, acc.id, "questions", 1, `t:${key()}`, { now: jan })).resolves.toBeTruthy();
    const s = await quotaSummary(ctx.db, acc.id, jan);
    expect(s.period).toBe("2027-01");
    expect(s.resetAt).toBe("2027-02-01T00:00:00.000Z");
  });

  it("voz: libro propio sin transcripción disponible sigue permitiendo escribir; demo transcribe sin guardar audio", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const own = await importBook(ctx, acc.id, fictionEpub("Voz"));
    const audio = new Uint8Array(2000).fill(1);
    await expect(transcribeQuestion(ctx, acc.id, own.id, { audio, mime: "audio/webm", durationMs: 4000 })).rejects.toMatchObject({ code: "transcription_unavailable" });
    await expect(transcribeQuestion(ctx, acc.id, own.id, { audio, mime: "audio/webm", durationMs: 45_000 })).rejects.toMatchObject({ code: "invalid_input" });
    const s = await addSampleBook(ctx, acc.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    const t = await transcribeQuestion(ctx, acc.id, s.id, { audio, mime: "audio/webm;codecs=opus", durationMs: 4000 });
    expect(t).toEqual({ text: "¿Por qué subió Mara al faro?", simulated: true });
    const tables = (await ctx.db.query("select table_name from information_schema.columns where table_schema = 'public' and data_type = 'bytea'")).rows;
    expect(tables).toEqual([]);
  });

  it("pregunta por voz completada descuenta una del total y una de voz", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    setTextAiForTests(new ExtractiveDouble(), { realBooks: true });
    const book = await importBook(ctx, acc.id, fictionEpub("Voz cupo"));
    await readChapter(ctx, acc.id, book.id, 0);
    await ask(ctx, acc.id, book.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key(), viaVoice: true });
    const q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.questions.used).toBe(1);
    expect(q.items.voice_questions.used).toBe(1);
  });
});

describe("Actividades (aceptación)", () => {
  it("se ofrecen tras leer el capítulo; reabrir no consume; la primera corrección cuenta; se puede saltar", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    setTextAiForTests(new ExtractiveDouble(), { realBooks: true });
    const book = await importBook(ctx, acc.id, fictionEpub("Actividad"));
    await expect(getOrCreateActivity(ctx, acc.id, book.id, 0)).rejects.toMatchObject({ code: "not_ready" });
    await readChapter(ctx, acc.id, book.id, 0);
    const act = await getOrCreateActivity(ctx, acc.id, book.id, 0);
    expect(act.status).toBe("ready");
    expect(act.questions.length).toBeGreaterThan(0);
    expect(act.questions.length).toBeLessThanOrEqual(3);
    expect(JSON.stringify(act.questions)).not.toContain("correct");
    let q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.activities.used).toBe(0);
    const fb = await answerActivity(ctx, acc.id, act.id!, act.questions[0]!.id, 1);
    expect(fb.correct).toBe(false);
    expect(fb.correctOption).toBe(0);
    expect(fb.passageId).toBeTruthy();
    const again = await getOrCreateActivity(ctx, acc.id, book.id, 0);
    expect(again.id).toBe(act.id);
    expect(again.answers[act.questions[0]!.id]!.choice).toBe(1);
    q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.activities.used).toBe(1);
    // Saltar otra actividad sin contestar libera su reserva.
    await readChapter(ctx, acc.id, book.id, 1);
    const act2 = await getOrCreateActivity(ctx, acc.id, book.id, 1);
    expect((await quotaSummary(ctx.db, acc.id)).items.activities.reserved).toBe(1);
    await skipActivity(ctx, acc.id, act2.id!);
    q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.activities.reserved).toBe(0);
    expect(q.items.activities.used).toBe(1);
  });

  it("demo: preguntas fundamentadas del capítulo con la explicación y el pasaje", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const s = await addSampleBook(ctx, acc.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    await readChapter(ctx, acc.id, s.id, 1);
    const act = await getOrCreateActivity(ctx, acc.id, s.id, 1);
    expect(act.questions[0]!.prompt).toBe("¿Por qué encendió Mara el faro?");
    const fb = await answerActivity(ctx, acc.id, act.id!, "q1", 0);
    expect(fb.correct).toBe(true);
    const loc = await locatePassage(ctx, acc.id, s.id, fb.passageId);
    expect(loc.anchor).toBe("c1-p3");
  });
});

describe("Publicidad (decisión de servidor)", () => {
  it("no se solicitan anuncios sin decisión de privacidad, para menores o audiencia desconocida, ni si se rechaza", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    // Edad sin indicar: no se pide anuncio y se invita a indicarla.
    expect((await adDecision(ctx, acc.id)).reason).toBe("needs_age");
    // Menor: nunca se pide (políticas de anuncios para menores).
    await setAudience(ctx, acc.id, "minor");
    expect((await adDecision(ctx, acc.id))).toMatchObject({ request: false, reason: "minor" });
    // Adulto: siempre se pide, no personalizado; no hay opción para apagarlo.
    await setAudience(ctx, acc.id, "adult");
    const d = await adDecision(ctx, acc.id);
    expect(d).toMatchObject({ request: true, reason: "ok", personalization: "none", mode: "mock", placement: "library_banner" });
    // La edad confirmada no se puede revertir para dejar de ver anuncios.
    await expect(setAudience(ctx, acc.id, "minor")).rejects.toMatchObject({ code: "invalid_input" });
    await expect(setAudience(ctx, acc.id, "unknown")).rejects.toMatchObject({ code: "invalid_input" });
    expect((await adDecision(ctx, acc.id)).request).toBe(true);
    // La antigua opción «no mostrar anuncios» ya no tiene efecto (la migración 0004 la anula).
    await ctx.db.query("update accounts set ad_privacy = 'declined' where id = $1", [acc.id]).catch(() => undefined);
    expect((await adDecision(ctx, acc.id)).request).toBe(true);
    setConfigForTests({ ADS_MODE: "off" });
    expect((await adDecision(ctx, acc.id)).reason).toBe("ads_off");
  });
});

describe("Importación: el cupo agotado no bloquea la lectura", () => {
  it("con 0 importaciones disponibles se sigue leyendo", async () => {
    setConfigForTests({ QUOTA_IMPORTS_PER_MONTH: "1" });
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const book = await importBook(ctx, acc.id, fictionEpub("Único"));
    await expect(startImport(ctx, acc.id, { bytes: fictionEpub("Otro"), rightsConfirmed: true, uploadKey: key() })).rejects.toMatchObject({ code: "quota_exceeded" });
    expect((await getChapterContent(ctx, acc.id, book.id, 0)).passages.length).toBeGreaterThan(0);
  });
});

describe("IA gratuita: sin límite mensual por defecto (decisión del 17-12-2026)", () => {
  it("preguntas, traducción y actividades no se limitan; voz, importaciones y libros activos sí", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    for (let i = 0; i < 40; i++) await reserveQuota(ctx.db, acc.id, "questions", 1, `q:${acc.id}:${i}`);
    await reserveQuota(ctx.db, acc.id, "translation_words", 50_000, `t:${acc.id}`);
    for (let i = 0; i < 12; i++) await reserveQuota(ctx.db, acc.id, "activities", 1, `a:${acc.id}:${i}`);
    const q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.questions).toMatchObject({ limit: null, remaining: null, reserved: 40 });
    expect(q.items.translation_words).toMatchObject({ limit: null, remaining: null });
    expect(q.items.activities).toMatchObject({ limit: null, remaining: null });
    expect(q.items.voice_questions.limit).toBe(3);
    expect(q.items.imports.limit).toBe(5);
    expect(q.activeBooks.limit).toBe(5);
    for (let i = 0; i < 3; i++) await reserveQuota(ctx.db, acc.id, "voice_questions", 1, `v:${acc.id}:${i}`);
    await expect(reserveQuota(ctx.db, acc.id, "voice_questions", 1, `v:${acc.id}:x`)).rejects.toMatchObject({ code: "quota_exceeded" });
    const sample = await addSampleBook(ctx, acc.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    const conv = (await getConversation(ctx, acc.id, sample.id)).quota;
    expect(conv.questions).toBeNull();
  });
});
