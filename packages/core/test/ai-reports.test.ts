import { afterEach, describe, expect, it } from "vitest";
import { setTextAiForTests } from "../src/ai";
import { drainJobs } from "../src/jobs/run";
import { getOrCreateActivity } from "../src/services/activities";
import { deleteBook } from "../src/services/books";
import { ask, getConversation } from "../src/services/chat";
import { confirmRead, getChapterContent } from "../src/services/reading";
import { listAiReports, markAiReportReviewed, reportAiResponse } from "../src/services/reports";
import { ExtractiveDouble, fictionEpub, importBook, key, makeCtx, metrics, newAccount } from "./helpers";

afterEach(() => setTextAiForTests(undefined));

async function setup() {
  const ctx = makeCtx();
  const acc = await newAccount(ctx);
  setTextAiForTests(new ExtractiveDouble(), { realBooks: true });
  const book = await importBook(ctx, acc.id, fictionEpub("Reportes"));
  const ch = await getChapterContent(ctx, acc.id, book.id, 0);
  for (const p of ch.passages) await confirmRead(ctx, acc.id, book.id, { start: p.start, end: p.end });
  const answer = await ask(ctx, acc.id, book.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key() });
  return { ctx, acc, book, answer };
}

describe("Reportar respuestas de la IA (política de Google Play)", () => {
  it("reporta una respuesta de la conversación, guarda una copia para revisarla y la marca como reportada", async () => {
    const { ctx, acc, book, answer } = await setup();
    expect(answer.role).toBe("assistant");
    expect((await getConversation(ctx, acc.id, book.id)).messages.find((m) => m.id === answer.id)?.reported).toBe(false);

    const r = await reportAiResponse(ctx, acc.id, { target: "chat_message", id: answer.id, reason: "offensive", note: "  Lenguaje ofensivo  " });
    expect(r).toMatchObject({ target: "chat_message", reason: "offensive" });
    const conv = await getConversation(ctx, acc.id, book.id);
    expect(conv.messages.find((m) => m.id === answer.id)?.reported).toBe(true);
    expect(conv.messages.filter((m) => m.role === "user").every((m) => m.reported === undefined)).toBe(true);

    const [row] = await listAiReports(ctx.db, { status: "open", limit: 500 }).then((rows) => rows.filter((x) => x.id === r.id));
    expect(row).toMatchObject({ target_kind: "chat_message", reason: "offensive", note: "Lenguaje ofensivo", content: answer.content, status: "open" });
    expect(metrics.some((m) => m.name === "ai_report" && m.tags.code === "offensive")).toBe(true);
    // Las métricas nunca llevan el contenido reportado.
    expect(JSON.stringify(metrics.filter((m) => m.name === "ai_report"))).not.toContain(answer.content);

    // Reportar otra vez actualiza el motivo en lugar de duplicar.
    const again = await reportAiResponse(ctx, acc.id, { target: "chat_message", id: answer.id, reason: "incorrect" });
    expect(again.id).toBe(r.id);
    expect((await ctx.db.query("select count(*)::int n from ai_reports where message_id = $1", [answer.id])).rows[0]!.n).toBe(1);

    await markAiReportReviewed(ctx.db, r.id);
    expect((await ctx.db.query("select status from ai_reports where id = $1", [r.id])).rows[0]!.status).toBe("reviewed");
  });

  it("reporta una actividad generada por IA", async () => {
    const { ctx, acc, book } = await setup();
    const act = await getOrCreateActivity(ctx, acc.id, book.id, 0);
    expect(act.status).toBe("ready");
    expect(act.reported).toBe(false);
    await reportAiResponse(ctx, acc.id, { target: "activity", id: act.id, reason: "incorrect", note: "La pregunta 2 no tiene sentido" });
    expect((await getOrCreateActivity(ctx, acc.id, book.id, 0)).reported).toBe(true);
    const row = (await ctx.db.query("select content from ai_reports where activity_id = $1", [act.id])).rows[0]!;
    expect(row.content).toContain(act.questions[0]!.prompt);
  });

  it("valida el motivo, la nota y la titularidad; no se reportan los mensajes del propio lector", async () => {
    const { ctx, acc, book, answer } = await setup();
    const other = await newAccount(ctx);
    await expect(reportAiResponse(ctx, acc.id, { target: "chat_message", id: answer.id, reason: "porque sí" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(reportAiResponse(ctx, acc.id, { target: "chat_message", id: answer.id, reason: "other", note: "x".repeat(501) })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(reportAiResponse(ctx, acc.id, { target: "translation", id: answer.id, reason: "other" })).rejects.toMatchObject({ code: "invalid_input" });
    // Otra cuenta no puede reportar (ni saber que existe) una respuesta ajena.
    await expect(reportAiResponse(ctx, other.id, { target: "chat_message", id: answer.id, reason: "other" })).rejects.toMatchObject({ code: "not_found" });
    const userMsg = (await getConversation(ctx, acc.id, book.id)).messages.find((m) => m.role === "user")!;
    await expect(reportAiResponse(ctx, acc.id, { target: "chat_message", id: userMsg.id, reason: "other" })).rejects.toMatchObject({ code: "not_found" });
    await expect(reportAiResponse(ctx, acc.id, { target: "chat_message", id: "no-es-un-id", reason: "other" })).rejects.toMatchObject({ code: "not_found" });
  });

  it("al eliminar el libro se borra la copia de lo reportado y queda solo el motivo", async () => {
    const { ctx, acc, book, answer } = await setup();
    const r = await reportAiResponse(ctx, acc.id, { target: "chat_message", id: answer.id, reason: "spoiler", note: "Me adelantó el final" });
    await deleteBook(ctx, acc.id, book.id, true);
    await expect(reportAiResponse(ctx, acc.id, { target: "chat_message", id: answer.id, reason: "other" })).rejects.toMatchObject({ code: "not_found" });
    await drainJobs(ctx, { force: true });
    expect((await ctx.db.query("select reason, content, note, message_id from ai_reports where id = $1", [r.id])).rows[0]).toEqual({
      reason: "spoiler",
      content: null,
      note: null,
      message_id: null,
    });
  });
});
