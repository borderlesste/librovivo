import { afterEach, describe, expect, it } from "vitest";
import { setTextAiForTests } from "../src/ai";
import { addSampleBook } from "../src/services/books";
import { ask, getConversation, setSpoilers } from "../src/services/chat";
import { confirmRead, getBookDetail, getChapterContent, locatePassage, saveResume, searchInBook } from "../src/services/reading";
import { drainJobs } from "../src/jobs/run";
import { quotaSummary } from "../src/quota/quota";
import { setTranscriberForTests } from "../src/services/voice";
import { ExtractiveDouble, fictionEpub, importBook, key, makeCtx, newAccount } from "./helpers";
import type { Ctx } from "../src/services/context";

/** Lee un capítulo completo en el flujo normal (página a página). */
async function readChapter(ctx: Ctx, accountId: string, bookId: string, idx: number) {
  const c = await getChapterContent(ctx, accountId, bookId, idx);
  for (const p of c.passages) await confirmRead(ctx, accountId, bookId, { start: p.start, end: p.end });
  await saveResume(ctx, accountId, bookId, { anchor: c.passages.at(-1)!.anchor });
}

afterEach(() => setTextAiForTests(undefined));

describe("Lector y progreso (aceptación)", () => {
  it("la posición se guarda como ancla y se restaura aunque cambie la paginación", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const book = await importBook(ctx, acc.id, fictionEpub("Posición"));
    await saveResume(ctx, acc.id, book.id, { anchor: "c1-p2" });
    // «Cerrar y volver»: otra lectura del estado desde el servidor.
    const d = await getBookDetail(ctx, acc.id, book.id);
    expect(d.resumeAnchor).toBe("c1-p2");
    expect(d.resumeChapter).toBe(1);
    expect(d.chapters[1]!.state).toBe("reading");
  });

  it("saltar de capítulo, abrir cita o buscar no confirma páginas saltadas", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const book = await importBook(ctx, acc.id, fictionEpub("Saltos"));
    const ch0 = await getChapterContent(ctx, acc.id, book.id, 0);
    // Lee solo la primera "página" del capítulo 0 y salta por índice al capítulo 2.
    await confirmRead(ctx, acc.id, book.id, { start: ch0.passages[0]!.start, end: ch0.passages[1]!.end });
    await saveResume(ctx, acc.id, book.id, { anchor: "c2-p0" });
    const results = await searchInBook(ctx, acc.id, book.id, "Bruno");
    expect(results.length).toBeGreaterThan(0);
    const d = await getBookDetail(ctx, acc.id, book.id);
    expect(d.chapters.map((c) => c.state)).toEqual(["reading", "unread", "reading"]);
    expect(d.percent).toBeLessThan(40);
    // Confirmar dos veces el mismo intervalo no suma dos veces.
    const p1 = await confirmRead(ctx, acc.id, book.id, { start: ch0.passages[0]!.start, end: ch0.passages[1]!.end });
    expect(p1.percent).toBe(d.percent);
    // Un intervalo que cruza capítulos se rechaza.
    await expect(confirmRead(ctx, acc.id, book.id, { start: 0, end: d.totalChars })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("llegar al final con huecos no marca el libro como terminado", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const book = await importBook(ctx, acc.id, fictionEpub("Final"));
    await readChapter(ctx, acc.id, book.id, 2);
    await saveResume(ctx, acc.id, book.id, { anchor: "c2-p2", atEnd: true });
    let d = await getBookDetail(ctx, acc.id, book.id);
    expect(d.reachedEnd).toBe(true);
    expect(d.finished).toBe(false);
    expect(d.chapters[2]!.state).toBe("read");
    await readChapter(ctx, acc.id, book.id, 0);
    await readChapter(ctx, acc.id, book.id, 1);
    d = await getBookDetail(ctx, acc.id, book.id);
    expect(d.finished).toBe(true);
    expect(d.percent).toBe(100);
  });
});

describe("Conversación con citas y «Sin spoilers» (aceptación)", () => {
  it("demo: pregunta disponible con ancla exacta; inexistente y futura → abstención sin descontar", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const s = await addSampleBook(ctx, acc.id, "isla-faros");
    await drainJobs(ctx, { force: true });
    await readChapter(ctx, acc.id, s.id, 0);
    await readChapter(ctx, acc.id, s.id, 1);

    const ok = await ask(ctx, acc.id, s.id, { question: "¿Por qué subió Mara al faro?", requestKey: key() });
    expect(ok.status).toBe("ok");
    expect(ok.content).toBe("Mara subió al faro para encenderlo y guiar al barco de vuelta al puerto.");
    expect(ok.citations.map((c) => c.anchor)).toEqual(["c1-p3"]);
    expect(ok.simulated).toBe(true);

    const none = await ask(ctx, acc.id, s.id, { question: "¿De qué color era el gato de Mara?", requestKey: key() });
    expect(none.status).toBe("abstained");
    expect(none.content).toBe("No encuentro respaldo en lo que llevas leído.");
    expect(none.citations).toEqual([]);

    // Hecho del capítulo 3, aún no leído.
    const future = await ask(ctx, acc.id, s.id, { question: "¿Quién construyó el segundo faro?", requestKey: key() });
    expect(future.status).toBe("abstained");
  });

  it("libro propio con proveedor real (doble): filtro antes de generar, citas verificadas, sin otro libro", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const a = await importBook(ctx, acc.id, fictionEpub("Libro A"));
    const other = await importBook(ctx, acc.id, fictionEpub("Libro B"));
    const otherPassage = (await ctx.db.query("select id from passages where book_id = $1 limit 1", [other.id])).rows[0]!.id;
    await readChapter(ctx, acc.id, a.id, 0);
    // Salto por índice al capítulo 3: no habilita su contenido.
    await saveResume(ctx, acc.id, a.id, { anchor: "c2-p1" });

    const r1 = await ask(ctx, acc.id, a.id, { question: "¿Qué fecha tenía grabada el reloj?", requestKey: key() });
    expect(r1.status).toBe("ok");
    expect(r1.citations[0]!.anchor).toBe("c0-p2");
    const allowedChapters = new Set(
      (await ctx.db.query("select chapter_idx from passages where id = any($1)", [double.calls.at(-1)!.passages])).rows.map((r) => r.chapter_idx),
    );
    expect([...allowedChapters]).toEqual([0]);

    const spoiler = await ask(ctx, acc.id, a.id, { question: "¿Quién era Rosalía, la capitana del velero?", requestKey: key() });
    expect(spoiler.status).toBe("abstained");

    // El modelo intenta citar un pasaje de otro libro: el servidor lo descarta.
    double.forgeCitation = otherPassage;
    const r2 = await ask(ctx, acc.id, a.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key() });
    expect(r2.citations.map((c) => c.passageId)).not.toContain(otherPassage);
    expect(r2.citations).toHaveLength(1);
    double.forgeCitation = null;

    // Cupo: solo las respuestas útiles descuentan (2 de 3).
    const q = await quotaSummary(ctx.db, acc.id);
    expect(q.items.questions.used).toBe(2);
  });

  it("desactivar «Sin spoilers» exige confirmación; al reactivarlo el historial con spoilers no entra al modelo", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const a = await importBook(ctx, acc.id, fictionEpub("Spoilers"));
    await readChapter(ctx, acc.id, a.id, 0);

    await expect(setSpoilers(ctx, acc.id, a.id, true, false)).rejects.toMatchObject({ code: "invalid_input" });
    await setSpoilers(ctx, acc.id, a.id, true, true);
    const sp = await ask(ctx, acc.id, a.id, { question: "¿Quién era Rosalía, la capitana del velero?", requestKey: key() });
    expect(sp.status).toBe("ok");
    expect(sp.scope).toBe("unrestricted");

    await setSpoilers(ctx, acc.id, a.id, false, false);
    await ask(ctx, acc.id, a.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key() });
    const last = double.calls.at(-1)!;
    // Historial enviado: solo mensajes "safe" (ninguno previo), y pasajes solo del capítulo leído.
    expect(last.history).toBe(0);
    const chs = (await ctx.db.query("select distinct chapter_idx from passages where id = any($1)", [last.passages])).rows.map((r) => r.chapter_idx);
    expect(chs).toEqual([0]);
    const conv = await getConversation(ctx, acc.id, a.id);
    expect(conv.spoilersAllowed).toBe(false);
    expect(conv.messages.filter((m) => m.scope === "unrestricted")).toHaveLength(2);
  });

  it("explicar pasaje usa solo el fragmento seleccionado (aunque no esté leído) y la misma cuota", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const a = await importBook(ctx, acc.id, fictionEpub("Explicar"));
    const ch = await getChapterContent(ctx, acc.id, a.id, 2);
    const p = ch.passages[1]!;
    const r = await ask(ctx, acc.id, a.id, { mode: "explain", selection: { passageId: p.id, text: "la R era de Rosalía" }, requestKey: key() });
    expect(r.status).toBe("ok");
    expect(double.calls.at(-1)!.passages).toEqual([p.id]);
    await expect(ask(ctx, acc.id, a.id, { mode: "explain", selection: { passageId: p.id, text: "texto que no está" }, requestKey: key() })).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect((await quotaSummary(ctx.db, acc.id)).items.questions.used).toBe(1);
    // Abrir la cita no mueve el punto de reanudación.
    await saveResume(ctx, acc.id, a.id, { anchor: "c0-p1" });
    const loc = await locatePassage(ctx, acc.id, a.id, r.citations[0]!.passageId);
    expect(loc.anchor).toBe(p.anchor);
    expect((await getBookDetail(ctx, acc.id, a.id)).resumeAnchor).toBe("c0-p1");
  });

  it("un libro propio sin proveedor habilitado no recibe respuestas falsas", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const a = await importBook(ctx, acc.id, fictionEpub("Sin IA"));
    await readChapter(ctx, acc.id, a.id, 0);
    await expect(ask(ctx, acc.id, a.id, { question: "¿Dónde encontró Lucía el reloj?", requestKey: key() })).rejects.toMatchObject({ code: "ai_unavailable" });
    const conv = await getConversation(ctx, acc.id, a.id);
    expect(conv.ai.available).toBe(false);
    expect(conv.messages).toHaveLength(0);
  });

  it("fallo técnico del proveedor no descuenta; reintento con la misma clave no duplica", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const a = await importBook(ctx, acc.id, fictionEpub("Fallos"));
    await readChapter(ctx, acc.id, a.id, 0);
    const k = key();
    double.failNext = 1;
    await expect(ask(ctx, acc.id, a.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: k })).rejects.toBeTruthy();
    expect((await quotaSummary(ctx.db, acc.id)).items.questions.used).toBe(0);
    const r1 = await ask(ctx, acc.id, a.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: k });
    const r2 = await ask(ctx, acc.id, a.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: k });
    expect(r2.id).toBe(r1.id);
    expect((await quotaSummary(ctx.db, acc.id)).items.questions.used).toBe(1);
  });
});

describe("Voz en la conversación (aceptación)", () => {
  afterEach(() => setTranscriberForTests(undefined));

  it("el navegador solo graba para el servidor si hay transcriptor; la demo solo sirve para libros de muestra", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const sample = await addSampleBook(ctx, acc.id, "isla-faros");
    await drainJobs(ctx);
    const own = await importBook(ctx, acc.id, fictionEpub("Voz propia"));
    // Configuración de pruebas: TRANSCRIPTION_PROVIDER=mock (simulado).
    expect((await getConversation(ctx, acc.id, sample.id)).voice.serverTranscription).toBe(true);
    expect((await getConversation(ctx, acc.id, own.id)).voice.serverTranscription).toBe(false);
    // Con un transcriptor real, también para libros propios.
    setTranscriberForTests({ name: "real", simulated: false, transcribe: async () => ({ text: "hola" }) });
    expect((await getConversation(ctx, acc.id, own.id)).voice.serverTranscription).toBe(true);
  });

  it("una pregunta dictada en el teléfono cuenta como pregunta por voz y cada mensaje lleva su idioma", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    setTextAiForTests(new ExtractiveDouble(), { realBooks: true });
    const a = await importBook(ctx, acc.id, fictionEpub("Dictado"));
    await readChapter(ctx, acc.id, a.id, 0);
    const before = await quotaSummary(ctx.db, acc.id);
    const m = await ask(ctx, acc.id, a.id, { question: "¿Dónde encontró Lucía el reloj?", requestKey: key(), viaVoice: true, uiLang: "es" });
    expect(m.lang).toBe("es");
    const after = await quotaSummary(ctx.db, acc.id);
    expect(after.items.voice_questions.used).toBe(before.items.voice_questions.used + 1);
    const conv = await getConversation(ctx, acc.id, a.id);
    expect(conv.messages.find((x) => x.role === "user")).toMatchObject({ viaVoice: true, lang: "es" });
  });
});
