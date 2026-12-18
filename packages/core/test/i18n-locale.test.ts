import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { abstainText } from "../src/ai/types";
import { guessQuestionLang } from "../src/ai/text";
import { accountFromSession, createSession, register, setUiLocale } from "../src/services/auth";
import { getConversation } from "../src/services/chat";
import { confirmRead, getChapterContent } from "../src/services/reading";
import {
  DEFAULT_UI_LOCALE,
  UI_LOCALE_NAMES,
  UI_LOCALES,
  isUiLocale,
  negotiateUiLocale,
  normalizeUiLocale,
  resolveUiLocale,
} from "../src/i18n/locale";
import { fictionEpub, importBook, makeCtx, newAccount } from "./helpers";

describe("idiomas de la interfaz", () => {
  it("son español, inglés, francés y portugués de Brasil, con nombre propio", () => {
    expect([...UI_LOCALES]).toEqual(["es", "en", "fr", "pt-BR"]);
    expect(DEFAULT_UI_LOCALE).toBe("es");
    for (const l of UI_LOCALES) expect(UI_LOCALE_NAMES[l]).toBeTruthy();
    expect(isUiLocale("fr")).toBe(true);
    expect(isUiLocale("pt")).toBe(false);
    expect(isUiLocale("de")).toBe(false);
  });

  it("normaliza etiquetas regionales al idioma de la interfaz", () => {
    expect(normalizeUiLocale("en-US")).toBe("en");
    expect(normalizeUiLocale("EN_gb")).toBe("en");
    expect(normalizeUiLocale("es-419")).toBe("es");
    expect(normalizeUiLocale("fr-CA")).toBe("fr");
    expect(normalizeUiLocale("pt")).toBe("pt-BR");
    expect(normalizeUiLocale("pt-PT")).toBe("pt-BR");
    expect(normalizeUiLocale("pt-BR")).toBe("pt-BR");
    expect(normalizeUiLocale("de-DE")).toBeNull();
    expect(normalizeUiLocale("")).toBeNull();
    expect(normalizeUiLocale(undefined)).toBeNull();
  });

  it("elige el primer idioma admitido de Accept-Language según los pesos", () => {
    expect(negotiateUiLocale("fr-FR,fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(negotiateUiLocale("de-DE,de;q=0.9,pt-BR;q=0.8,en;q=0.7")).toBe("pt-BR");
    expect(negotiateUiLocale("en;q=0.5, es;q=0.9")).toBe("es");
    expect(negotiateUiLocale("de, ja, *")).toBeNull();
    expect(negotiateUiLocale("fr;q=0, en")).toBe("en");
    expect(negotiateUiLocale("")).toBeNull();
    expect(negotiateUiLocale(null)).toBeNull();
  });

  it("prioridad: ?lang › cuenta › cookie › navegador › español", () => {
    const all = { query: "fr", account: "en", cookie: "pt-BR", acceptLanguage: "es-ES" };
    expect(resolveUiLocale(all)).toBe("fr");
    expect(resolveUiLocale({ ...all, query: null })).toBe("en");
    expect(resolveUiLocale({ ...all, query: "xx", account: null })).toBe("pt-BR");
    expect(resolveUiLocale({ acceptLanguage: "pt-BR,pt;q=0.9" })).toBe("pt-BR");
    expect(resolveUiLocale({ acceptLanguage: "de-DE" })).toBe("es");
    expect(resolveUiLocale({})).toBe("es");
  });
});

describe("idioma guardado en la cuenta", () => {
  it("se registra con el idioma de la interfaz y se cambia desde Ajustes", async () => {
    const ctx = makeCtx();
    const acc = await register(ctx.db, `idioma-${randomUUID()}@prueba.test`, "contraseña-segura", "fr-CA");
    expect(acc.ui_locale).toBe("fr");
    expect(await setUiLocale(ctx.db, acc.id, "pt-BR")).toBe("pt-BR");
    const { token } = await createSession(ctx.db, acc.id);
    expect((await accountFromSession(ctx.db, token))?.ui_locale).toBe("pt-BR");
    await expect(setUiLocale(ctx.db, acc.id, "de")).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("sin idioma válido al registrarse queda en español", async () => {
    const ctx = makeCtx();
    expect((await register(ctx.db, `idioma-${randomUUID()}@prueba.test`, "contraseña-segura")).ui_locale).toBe("es");
    expect((await register(ctx.db, `idioma-${randomUUID()}@prueba.test`, "contraseña-segura", "ja")).ui_locale).toBe("es");
  });

  it("si la base aún no tiene la migración 0006, registra en español en vez de fallar", async () => {
    const calls: unknown[][] = [];
    const oldDb = {
      async query(_sql: string, params?: unknown[]) {
        calls.push(params ?? []);
        if (params?.[2] !== "es" && params?.[2] !== "pt-BR") throw Object.assign(new Error("check"), { code: "23514" });
        return { rows: [{ id: "x", email: params[0], ui_locale: params[2], audience: "adult" }] };
      },
    };
    const acc = await register(oldDb as never, "viejo@example.com", "secreto-123", "fr");
    expect(acc.ui_locale).toBe("es");
    expect(calls.map((c) => c[2])).toEqual(["fr", "es"]);
  });

  it("la base de datos admite los cuatro idiomas y rechaza otros", async () => {
    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    for (const l of UI_LOCALES) await ctx.db.query("update accounts set ui_locale = $2 where id = $1", [acc.id, l]);
    await expect(ctx.db.query("update accounts set ui_locale = 'de' where id = $1", [acc.id])).rejects.toThrow();
  });
});

describe("textos del servidor en francés", () => {
  it("abstención, detección de preguntas y sugerencias", async () => {
    expect(abstainText("fr")).toMatch(/lu/);
    expect(guessQuestionLang("Pourquoi Mara est-elle montée au phare ?", "es")).toBe("fr");
    expect(guessQuestionLang("Qu'est-ce que Lucía a trouvé dans le grenier ?", "en")).toBe("fr");
    expect(guessQuestionLang("¿Por qué subió Mara al faro?", "fr")).toBe("es");
    expect(guessQuestionLang("Por que você não regou?", "fr")).toBe("pt-BR");

    const ctx = makeCtx();
    const acc = await newAccount(ctx);
    const book = await importBook(ctx, acc.id, fictionEpub("Sugerencias en francés"));
    const c = await getChapterContent(ctx, acc.id, book.id, 0);
    for (const p of c.passages) await confirmRead(ctx, acc.id, book.id, { start: p.start, end: p.end });
    const conv = await getConversation(ctx, acc.id, book.id, "fr");
    expect(conv.suggestions.length).toBeGreaterThan(0);
    for (const s of conv.suggestions) expect(s).toMatch(/^(Que se passe-t-il|Quelles étapes)/);
  });
});
