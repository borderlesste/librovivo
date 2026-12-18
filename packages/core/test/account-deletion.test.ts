import { afterEach, describe, expect, it } from "vitest";
import { setTextAiForTests } from "../src/ai";
import { drainJobs } from "../src/jobs/run";
import { accountFromSession, createSession, login, register } from "../src/services/auth";
import { accountPurgeStatus, deleteAccount, deleteAccountWithCredentials } from "../src/services/account";
import { ask } from "../src/services/chat";
import { getLibrary } from "../src/services/library";
import { confirmRead, getBookDetail, getChapterContent } from "../src/services/reading";
import { reportAiResponse } from "../src/services/reports";
import { ExtractiveDouble, fictionEpub, importBook, key, makeCtx, metrics, newAccount } from "./helpers";

const PASSWORD = "contraseña-segura";

afterEach(() => setTextAiForTests(undefined));

async function readChapter(ctx: ReturnType<typeof makeCtx>, accountId: string, bookId: string, idx: number) {
  const ch = await getChapterContent(ctx, accountId, bookId, idx);
  for (const p of ch.passages) await confirmRead(ctx, accountId, bookId, { start: p.start, end: p.end });
}

async function count(ctx: ReturnType<typeof makeCtx>, sql: string, params: unknown[]): Promise<number> {
  return (await ctx.db.query<{ n: number }>(sql, params)).rows[0]!.n;
}

describe("Eliminar la cuenta (requisito de Google Play)", () => {
  it("desde la app: pide confirmación y contraseña; cierra la sesión y retira el acceso enseguida", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const book = await importBook(ctx, acc.id, fictionEpub("Cuenta para borrar"));
    const { token } = await createSession(ctx.db, acc.id);

    await expect(deleteAccount(ctx, acc.id, { password: PASSWORD, confirm: false })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(deleteAccount(ctx, acc.id, { password: "otra-cosa", confirm: true })).rejects.toMatchObject({ code: "forbidden" });
    expect(await accountFromSession(ctx.db, token)).not.toBeNull();

    const r = await deleteAccount(ctx, acc.id, { password: PASSWORD, confirm: true });
    expect(r).toEqual({ deleted: true, purge: "pending" });
    // Sin sesión, sin acceso a libros y sin poder entrar con las credenciales anteriores.
    expect(await accountFromSession(ctx.db, token)).toBeNull();
    await expect(getBookDetail(ctx, acc.id, book.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await getLibrary(ctx, acc.id)).books).toHaveLength(0);
    await expect(login(ctx.db, acc.email, PASSWORD)).rejects.toMatchObject({ code: "unauthorized" });
    // El correo queda libre para una cuenta nueva.
    const again = await register(ctx.db, acc.email, PASSWORD);
    expect(again.id).not.toBe(acc.id);
    expect(metrics.some((m) => m.name === "account_deleted" && m.tags.op === "app")).toBe(true);
  });

  it("la purga borra archivos y datos; reintenta ante fallos del almacenamiento y solo termina al comprobarlo", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const double = new ExtractiveDouble();
    setTextAiForTests(double, { realBooks: true });
    const book = await importBook(ctx, acc.id, fictionEpub("Todo fuera"));
    await readChapter(ctx, acc.id, book.id, 0);
    const answer = await ask(ctx, acc.id, book.id, { question: "¿Dónde encontró Lucía el reloj de arena?", requestKey: key() });
    await reportAiResponse(ctx, acc.id, { target: "chat_message", id: answer.id, reason: "incorrect", note: "No cita bien" });
    await ctx.db.query("insert into categories(account_id, name) values ($1, 'Mi categoría')", [acc.id]);
    expect([...ctx.storage.objects.keys()].some((k) => k.includes(book.id))).toBe(true);

    ctx.storage.failDeletes = 2;
    await deleteAccount(ctx, acc.id, { password: PASSWORD, confirm: true });
    // La copia de la respuesta reportada se quita en el acto.
    expect((await ctx.db.query("select content, note from ai_reports where account_id = $1", [acc.id])).rows[0]).toEqual({ content: null, note: null });

    await drainJobs(ctx, { max: 1, force: true });
    expect(await accountPurgeStatus(ctx.db, acc.id)).toBe("pending");
    await drainJobs(ctx, { force: true });
    expect(await accountPurgeStatus(ctx.db, acc.id)).toBe("done");

    expect([...ctx.storage.objects.keys()].some((k) => k.includes(book.id))).toBe(false);
    for (const t of ["books", "conversations", "activities", "translations", "reading_state", "categories", "quota_usage", "sessions", "jobs"]) {
      expect(await count(ctx, `select count(*)::int n from ${t} where account_id = $1`, [acc.id]), t).toBe(0);
    }
    for (const t of ["passages", "chapters"]) {
      expect(await count(ctx, `select count(*)::int n from ${t} where book_id = $1`, [book.id]), t).toBe(0);
    }
    // Queda solo el reporte anónimo: motivo, tipo y fecha.
    const rep = (await ctx.db.query("select account_id, book_id, message_id, content, note, reason from ai_reports where reason = 'incorrect' and book_id is null and message_id is null")).rows;
    expect(rep.length).toBeGreaterThan(0);
    expect(rep.every((r) => r.account_id === null && r.content === null && r.note === null)).toBe(true);
  });

  it("desde la página web pública: correo y contraseña, sin revelar si la cuenta existe", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const other = await newAccount(ctx);
    const otherBook = await importBook(ctx, other.id, fictionEpub("De otra persona"));

    await expect(deleteAccountWithCredentials(ctx, { email: acc.email, password: PASSWORD, confirm: false })).rejects.toMatchObject({ code: "invalid_input" });
    const wrong = await deleteAccountWithCredentials(ctx, { email: acc.email, password: "mala-contraseña", confirm: true }).catch((e) => e);
    const missing = await deleteAccountWithCredentials(ctx, { email: "nadie@prueba.test", password: PASSWORD, confirm: true }).catch((e) => e);
    expect(wrong).toMatchObject({ code: "unauthorized" });
    expect(missing).toMatchObject({ code: "unauthorized", message: wrong.message });

    await deleteAccountWithCredentials(ctx, { email: `  ${acc.email.toUpperCase()} `, password: PASSWORD, confirm: true });
    await drainJobs(ctx, { force: true });
    expect(await accountPurgeStatus(ctx.db, acc.id)).toBe("done");
    // Pedirlo otra vez no encuentra la cuenta.
    await expect(deleteAccountWithCredentials(ctx, { email: acc.email, password: PASSWORD, confirm: true })).rejects.toMatchObject({ code: "unauthorized" });
    // La otra cuenta sigue intacta.
    expect(await accountPurgeStatus(ctx.db, other.id)).toBe("active");
    expect((await getBookDetail(ctx, other.id, otherBook.id)).title).toBe("De otra persona");
  });

  it("la purga nunca borra una cuenta activa", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    await ctx.db.query("insert into jobs(kind, account_id, idempotency_key) values ('purge_account', $1, $2)", [acc.id, `purge_account:${acc.id}`]);
    await drainJobs(ctx, { force: true });
    expect(await accountPurgeStatus(ctx.db, acc.id)).toBe("active");
    expect((await ctx.db.query("select status, last_error from jobs where idempotency_key = $1", [`purge_account:${acc.id}`])).rows[0]).toMatchObject({
      status: "failed",
      last_error: "account_not_closed",
    });
  });
});
