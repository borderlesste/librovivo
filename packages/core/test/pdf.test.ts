import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildPdf, wrap, type PdfPageSpec } from "../src/pdf/build";
import { isPdf, parsePdf } from "../src/pdf/parse";

const LIMITS = { maxBytes: 5_000_000, maxUncompressedBytes: 20_000_000, maxFiles: 500, maxTextChars: 1_000_000 };

const P1 =
  "It was the third winter on the island when the lighthouse keeper found the letter tucked between two loose stones of the old wall. Nobody had written to her in years.";
const P2 =
  "She read it twice by the light of the lamp, then folded it and put it in the pocket of her coat. Outside, the wind kept counting the waves one by one.";

function para(text: string, gap = 8) {
  return wrap(text).map((t, i) => ({ text: t, gapBefore: i === 0 ? gap : 0 }));
}

function chapter(title: string, extra: PdfPageSpec = {}): PdfPageSpec {
  return { header: "The Lighthouse Letters", pageNumber: true, lines: [{ text: title, size: 18 }, ...para(P1, 14), ...para(P2)], ...extra };
}

describe("importador PDF", () => {
  it("reconoce la cabecera %PDF-", () => {
    expect(isPdf(buildPdf({ pages: [{ lines: [{ text: "hola" }] }] }))).toBe(true);
    expect(isPdf(new TextEncoder().encode("PK\u0003\u0004"))).toBe(false);
  });

  it("usa los marcadores como capítulos y reconstruye párrafos sin cabeceras ni números de página", async () => {
    const pdf = buildPdf({
      title: "The Lighthouse Letters",
      author: "Mara Ilan",
      lang: "en-US",
      pages: [chapter("One: The Letter"), chapter("Two: The Answer"), chapter("Three: The Boat")],
      outline: [
        { title: "One: The Letter", page: 0 },
        { title: "Two: The Answer", page: 1 },
        { title: "Three: The Boat", page: 2 },
      ],
    });
    const p = await parsePdf(pdf, LIMITS);
    expect(p.format).toBe("pdf");
    expect(p.title).toBe("The Lighthouse Letters");
    expect(p.author).toBe("Mara Ilan");
    expect(p.language).toBe("en");
    expect(p.hadToc).toBe(true);
    expect(p.chapters.map((c) => c.title)).toEqual(["One: The Letter", "Two: The Answer", "Three: The Boat"]);
    const first = p.passages.filter((x) => x.chapterIdx === 0);
    expect(first.map((x) => [x.anchor, x.kind, x.text])).toEqual([
      ["c0-p0", "h", "One: The Letter"],
      ["c0-p1", "p", P1],
      ["c0-p2", "p", P2],
    ]);
    const all = p.passages.map((x) => x.text).join("\n");
    expect(all).not.toMatch(/The Lighthouse Letters/); // la cabecera repetida no es contenido
    expect(all).not.toMatch(/^\d+$/m); // ni los números de página
    p.passages.forEach((x, i) => i > 0 && expect(x.start).toBe(p.passages[i - 1]!.end));
    expect(p.totalChars).toBe(p.passages.at(-1)!.end);
  });

  it("sin marcadores, divide por encabezados de capítulo y une párrafos partidos entre páginas y palabras con guion", async () => {
    const L = (text: string, gapBefore = 0) => ({ text, gapBefore });
    const pdf = buildPdf({
      pages: [
        {
          lines: [
            { text: "Capítulo 1", size: 18 },
            L("Era una tarde de lluvia y el faro llevaba encendido desde el medio-", 14),
            L("día, cuando la barca del correo apareció por fin detrás de las rocas"),
            L("negras del cabo y todos bajaron corriendo al muelle."),
            L("La guardiana miró el mar desde la ventana y siguió escribiendo en su", 8),
            L("cuaderno de tapas azules, con letra pequeña y apretada, sobre la"),
          ],
        },
        { lines: [L("isla, las gaviotas y el viento del norte. Después cerró la puerta y se"), L("quedó dormida junto a la estufa.")] },
        {
          lines: [
            { text: "Capítulo 2", size: 18 },
            L("Por la mañana llegó la barca del correo con tres cartas y un paquete", 14),
            L("pequeño envuelto en papel de estraza y atado con un cordel rojo."),
          ],
        },
      ],
    });
    const p = await parsePdf(pdf, LIMITS, { fileName: "cuaderno.pdf" });
    expect(p.title).toBe("cuaderno");
    expect(p.hadToc).toBe(false);
    expect(p.chapters.map((c) => c.title)).toEqual(["Capítulo 1", "Capítulo 2"]);
    expect(p.passages.map((x) => x.text)).toEqual([
      "Capítulo 1",
      "Era una tarde de lluvia y el faro llevaba encendido desde el mediodía, cuando la barca del correo apareció por fin detrás de las rocas negras del cabo y todos bajaron corriendo al muelle.",
      "La guardiana miró el mar desde la ventana y siguió escribiendo en su cuaderno de tapas azules, con letra pequeña y apretada, sobre la isla, las gaviotas y el viento del norte. Después cerró la puerta y se quedó dormida junto a la estufa.",
      "Capítulo 2",
      "Por la mañana llegó la barca del correo con tres cartas y un paquete pequeño envuelto en papel de estraza y atado con un cordel rojo.",
    ]);
    expect(p.language).toBe("es");
  });

  it("sin marcadores ni encabezados, agrupa por páginas", async () => {
    const pages: PdfPageSpec[] = Array.from({ length: 12 }, (_, i) => ({ lines: [...para(`Page ${i + 1} begins here. ${P1}`, 0), ...para(P2)] }));
    const p = await parsePdf(buildPdf({ title: "Notes", pages }), LIMITS);
    expect(p.chapters.map((c) => c.title)).toEqual(["Páginas 1–10", "Páginas 11–12"]);
  });

  it("rechaza PDF escaneados, sin texto suficiente o dañados", async () => {
    await expect(parsePdf(buildPdf({ pages: [{ scanned: true }, { scanned: true }, { scanned: true }] }), LIMITS)).rejects.toMatchObject({ code: "pdf_no_text" });
    // Mayoría de páginas escaneadas con una portada con texto.
    const mostly = buildPdf({ pages: [{ lines: para(P1 + " " + P2, 0) }, { scanned: true }, { scanned: true }, { scanned: true }] });
    await expect(parsePdf(mostly, LIMITS)).rejects.toMatchObject({ code: "pdf_no_text" });
    await expect(parsePdf(new TextEncoder().encode("%PDF-1.7\nnada"), LIMITS)).rejects.toMatchObject({ code: "invalid_pdf" });
    await expect(parsePdf(new TextEncoder().encode("no soy un pdf"), LIMITS)).rejects.toMatchObject({ code: "invalid_pdf" });
  });

  it("aplica los límites de tamaño, páginas y texto", async () => {
    const pdf = buildPdf({ pages: [chapter("One"), chapter("Two"), chapter("Three")] });
    await expect(parsePdf(pdf, { ...LIMITS, maxBytes: 100 })).rejects.toMatchObject({ code: "file_too_large" });
    await expect(parsePdf(pdf, { ...LIMITS, maxPages: 2 })).rejects.toMatchObject({ code: "too_many_pages" });
    await expect(parsePdf(pdf, { ...LIMITS, maxTextChars: 300 })).rejects.toMatchObject({ code: "too_much_text" });
  });

  it("ignora títulos basura de los metadatos", async () => {
    const p = await parsePdf(buildPdf({ title: "Microsoft Word - borrador3.docx", pages: [chapter("Prólogo")] }), LIMITS, { fileName: "Mi libro.pdf" });
    expect(p.title).toBe("Mi libro");
  });
});

describe("PDF protegidos", () => {
  const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}.pdf`, import.meta.url)));
  it("rechaza los que piden contraseña o prohíben copiar el texto", async () => {
    await expect(parsePdf(fixture("protegido-contrasena"), LIMITS)).rejects.toMatchObject({ code: "pdf_protected" });
    await expect(parsePdf(fixture("protegido-sin-copia"), LIMITS)).rejects.toMatchObject({ code: "pdf_protected" });
  });
  it("acepta un PDF cifrado que permite copiar el texto", async () => {
    const p = await parsePdf(fixture("cifrado-permite-copiar"), LIMITS);
    expect(p.passages[0]!.text).toMatch(/^It was the third winter/);
  });
});
