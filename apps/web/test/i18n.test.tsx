import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UI_LOCALES } from "@libro-vivo/core/client";
import { es, type MessageKey } from "@/i18n/es";
import { MESSAGES, formatLongDate, localizedError, serverText, translate } from "@/i18n/messages";
import { Rich } from "@/i18n/Rich";

const KEYS = Object.keys(es) as MessageKey[];
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const OTHER = UI_LOCALES.filter((l) => l !== "es");

/** Textos que pueden coincidir con el español (nombres propios, cognados idénticos). */
const SAME_ALLOWED = new Set<MessageKey>([
  "app.name",
  "reader.original",
  "listen.voice",
  "chat.title",
  "chat.suggestions",
  "listen.pause",
  "reader.page",
  "act.correct",
  "reader.pages",
  "quota.imports",
  "lib.read",
  "lib.count",
  "import.title",
  "lib.import",
  "settings.activeBooksValue",
  "act.title",
  "book.index",
  "ads.label",
  "settings.ads",
  "report.button",
  "tr.status.partial",
  "tr.status.available",
  "quota.activities",
  "listen.speed",
  "auth.email",
  "lang.label",
  "reader.chapterN",
  "tr.glossaryTarget",
  "quota.questions",
  "reader.lang",
  "tr.status.queued",
  "lib.preparing",
  "lib.allCategories",
  "lib.progress.all",
  "settings.privacy",
  "legal.privacy",
  "report.cancel",
  "common.cancel",
  "import.cancel",
  "common.confirm",
  "lib.continue",
  "lib.ready",
  "chat.noSpoilers",
  "chat.spoilersOn",
  "chat.disableYes",
  "settings.title",
  "nav.settings",
  "nav.library",
  "auth.tabs",
  "book.category",
  "lib.category",
  "chat.simulated",
  "reader.translated",
  "reader.aiTranslation",
  "reader.seeOriginal",
  "lib.title",
  "tr.retry",
  "lib.retry",
  "common.retry",
  "act.retry",
  "lib.progress.reading",
  "listen.online",
  "settings.delete",
  "quota.available",
  "quota.exhausted",
  "lib.sampleBadge",
  "chat.unavailable",
  // Iguales en portugués y español:
  "auth.submitLogin",
  "reader.prev",
  "tr.source",
  "tr.detected",
  "chat.send",
  "chat.show",
  "chat.hide",
  "act.finish",
  "reader.searchButton",
  "reader.fontBigger",
]);

describe("diccionarios de la interfaz", () => {
  it.each(UI_LOCALES)("%s tiene todas las claves, sin vacíos ni claves sobrantes", (l) => {
    const dict = MESSAGES[l];
    expect(Object.keys(dict).sort()).toEqual([...KEYS].sort());
    for (const k of KEYS) expect(dict[k].trim(), `${l}:${k}`).not.toBe("");
  });

  it.each(OTHER)("%s conserva los mismos marcadores {x} y marcas de formato que el español", (l) => {
    for (const k of KEYS) {
      expect(placeholders(MESSAGES[l][k]), `${l}:${k}`).toEqual(placeholders(es[k]));
      expect((MESSAGES[l][k].match(/\*\*/g) ?? []).length, `${l}:${k} negrita`).toBe((es[k].match(/\*\*/g) ?? []).length);
    }
  });

  it.each(OTHER)("%s está traducido de verdad (no copia el español)", (l) => {
    const same = KEYS.filter((k) => MESSAGES[l][k] === es[k] && !SAME_ALLOWED.has(k));
    expect(same, `${l}: claves sin traducir`).toEqual([]);
  });

  it("los textos nuevos de privacidad, eliminación de cuenta, reporte de IA y voz existen en los cuatro idiomas", () => {
    const prefixes = ["del.", "delForm.", "legal.", "priv.", "report.", "consent.", "chat.mic", "chat.listening", "chat.nativeVoiceNote", "chat.voice", "listen."];
    const keys = KEYS.filter((k) => prefixes.some((p) => k.startsWith(p)));
    expect(keys.length).toBeGreaterThan(50);
    for (const l of OTHER) for (const k of keys) if (!SAME_ALLOWED.has(k)) expect(MESSAGES[l][k], `${l}:${k}`).not.toBe(es[k]);
  });
});

describe("traducción y mensajes", () => {
  it("sustituye variables y usa el español si faltara una clave", () => {
    expect(translate("en", "reader.page", { x: 2, y: 9 })).toBe("Page 2 of 9");
    expect(translate("fr", "lib.read", { p: 40 })).toBe("40 % lu");
    expect(translate("pt-BR", "act.done", { c: 3, t: 4 })).toBe("Pronto! Você acertou 3 de 4.");
    expect(translate("en", "del.forgotContact")).toContain("{email}");
  });

  it("errores de la API: en español el del servidor; en otros idiomas, el del código", () => {
    expect(localizedError("es", "conflict", "Ya existe una cuenta con ese correo.")).toBe("Ya existe una cuenta con ese correo.");
    expect(localizedError("en", "conflict", "Ya existe una cuenta con ese correo.")).toBe(MESSAGES.en["err.conflict"]);
    expect(localizedError("fr", "rate_limited", "Demasiadas solicitudes")).toBe(MESSAGES.fr["err.rate_limited"]);
    expect(localizedError("pt-BR", "offline", undefined)).toBe(MESSAGES["pt-BR"]["common.offline"]);
    expect(localizedError("en", "codigo_desconocido", "algo")).toBe(MESSAGES.en["common.errorRetry"]);
    expect(localizedError("es", undefined, undefined)).toBe(es["err.internal"]);
  });

  it("texto del servidor (solo en español) con alternativa traducida", () => {
    expect(serverText("es", "La IA está en mantenimiento.", "chat.unavailableGeneric")).toBe("La IA está en mantenimiento.");
    expect(serverText("es", null, "act.noMaterial")).toBe(es["act.noMaterial"]);
    expect(serverText("en", "La IA está en mantenimiento.", "chat.unavailableGeneric")).toBe(MESSAGES.en["chat.unavailableGeneric"]);
  });

  it("fecha larga en el idioma de la página", () => {
    expect(formatLongDate("2026-12-18", "es")).toBe("18 de diciembre de 2026");
    expect(formatLongDate("2026-12-18", "en")).toBe("December 18, 2026");
    expect(formatLongDate("2026-12-18", "fr")).toBe("18 décembre 2026");
    expect(formatLongDate("2026-12-18", "pt-BR")).toBe("18 de dezembro de 2026");
  });

  it("<Rich> pinta negrita, cursiva y nodos en los marcadores", () => {
    const html = renderToStaticMarkup(<Rich text="Hola **Libro Vivo**, ve a *Ajustes* y escribe a {email}." vars={{ email: <a href="mailto:x@y.z">x@y.z</a> }} />);
    expect(html).toBe('Hola <strong>Libro Vivo</strong>, ve a <em>Ajustes</em> y escribe a <a href="mailto:x@y.z">x@y.z</a>.');
  });
});
