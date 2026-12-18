import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { UI_LOCALES } from "@libro-vivo/core/client";
import { LegalHeader, legalAlternates } from "@/components/LegalHeader";
import { PolicyEn } from "@/app/privacidad/policy/en";
import { PolicyEs } from "@/app/privacidad/policy/es";
import { PolicyFr } from "@/app/privacidad/policy/fr";
import { PolicyPtBR } from "@/app/privacidad/policy/pt-BR";
import { middleware } from "@/middleware";

const POLICIES = { es: PolicyEs, en: PolicyEn, fr: PolicyFr, "pt-BR": PolicyPtBR } as const;
const EMAIL = "privacidad@ejemplo.test";

function render(locale: keyof typeof POLICIES) {
  const Policy = POLICIES[locale];
  return renderToStaticMarkup(<Policy contactLink={<a href={`mailto:${EMAIL}`}>{EMAIL}</a>} date="18" />);
}
const count = (html: string, tag: string) => (html.match(new RegExp(`<${tag}[\\s>]`, "g")) ?? []).length;

describe("política de privacidad en cuatro idiomas", () => {
  const es = render("es");

  it.each(UI_LOCALES)("%s tiene la misma estructura que el original en español", (l) => {
    const html = render(l);
    for (const tag of ["h1", "h2", "h3", "li", "tr", "td", "table", "strong", "em"]) expect(count(html, tag), `${l} <${tag}>`).toBe(count(es, tag));
    expect(count(html, "h2")).toBe(11);
  });

  it.each(UI_LOCALES)("%s muestra el correo de privacidad y enlaza la eliminación de cuenta en su idioma", (l) => {
    const html = render(l);
    expect((html.match(new RegExp(EMAIL.replace(".", "\\."), "g")) ?? []).length).toBeGreaterThanOrEqual(8); // 4 enlaces × (href + texto)
    expect(html).toContain(`href="/eliminar-cuenta?lang=${l}"`);
    for (const url of ["https://www.freeai.com/privacy", "https://policies.google.com/privacy", "https://firebase.google.com/support/privacy"]) expect(html).toContain(url);
    // Datos clave que Play revisa: retención de 30 días, edad mínima, proveedores.
    for (const word of ["30", "13", "FreeAI", "AdMob", "Crashlytics", "Supabase", "Vercel", "Nexovax LLC"]) expect(html, `${l}: ${word}`).toContain(word);
  });

  it("las traducciones no dejan texto en español", () => {
    for (const l of ["en", "fr", "pt-BR"] as const) {
      const html = render(l);
      for (const es of ["Tus libros", "Eliminar cuenta", "Datos que tratamos", "escríbenos", "Cuánto tiempo"]) expect(html, `${l}: «${es}»`).not.toContain(es);
    }
  });
});

describe("cabecera de las páginas legales", () => {
  it("enlaza las páginas en el idioma actual y ofrece los cuatro idiomas", () => {
    const html = renderToStaticMarkup(<LegalHeader locale="fr" path="/eliminar-cuenta" />);
    expect(html).toContain('href="/privacidad?lang=fr"');
    expect(html).toContain(">Confidentialité<");
    expect(html).toContain('aria-current="page">Français<');
    for (const l of ["es", "en", "pt-BR"]) expect(html).toContain(`href="/eliminar-cuenta?lang=${l}"`);
  });

  it("hreflang absolutos para cada idioma", () => {
    const alt = legalAlternates("https://web.example/", "/privacidad", "en");
    expect(alt.canonical).toBe("https://web.example/privacidad?lang=en");
    expect(alt.languages).toMatchObject({ es: "https://web.example/privacidad?lang=es", "pt-BR": "https://web.example/privacidad?lang=pt-BR", "x-default": "https://web.example/privacidad" });
  });
});

describe("?lang= en la URL", () => {
  it("fija el idioma de la petición y lo guarda en una cookie", () => {
    const res = middleware(new NextRequest("https://web.example/privacidad?lang=pt"));
    expect(res.cookies.get("lv_lang")?.value).toBe("pt-BR");
    expect(res.headers.get("x-middleware-request-x-lv-lang")).toBe("pt-BR");
  });

  it("ignora idiomas no admitidos y no deja pasar la cabecera interna desde fuera", () => {
    const res = middleware(new NextRequest("https://web.example/privacidad?lang=de", { headers: { "x-lv-lang": "fr" } }));
    expect(res.cookies.get("lv_lang")).toBeUndefined();
    expect(res.headers.get("x-middleware-request-x-lv-lang")).toBeNull();
  });
});
