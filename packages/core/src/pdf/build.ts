/**
 * Generador mínimo de PDF (texto Helvetica, sin compresión) para pruebas y muestras.
 * No pretende cubrir el formato: solo produce PDF válidos con texto seleccionable,
 * marcadores opcionales y páginas «escaneadas» (dibujo sin texto).
 */

export interface PdfLine {
  text: string;
  /** Tamaño de letra; por defecto 11. */
  size?: number;
  /** Espacio extra antes de la línea (separa párrafos). */
  gapBefore?: number;
}

export interface PdfPageSpec {
  lines?: PdfLine[];
  /** Página sin texto: solo un rectángulo gris, como un escaneo. */
  scanned?: boolean;
  /** Texto repetido arriba (cabecera) y número de página abajo. */
  header?: string;
  pageNumber?: boolean;
}

export interface PdfSpec {
  title?: string;
  author?: string;
  lang?: string;
  pages: PdfPageSpec[];
  /** Marcadores de primer nivel: título y página (desde 0). */
  outline?: Array<{ title: string; page: number }>;
}

const enc = new TextEncoder();

/** WinAnsi básico: Latin-1 directo; lo demás, «?». */
function pdfString(s: string): string {
  let out = "(";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === "(" || ch === ")" || ch === "\\") out += "\\" + ch;
    else if (c < 32) out += " ";
    else if (c < 127) out += ch;
    else if (c <= 255) out += "\\" + c.toString(8).padStart(3, "0");
    else if (ch === "’" || ch === "‘") out += "'";
    else if (ch === "“" || ch === "”") out += '"';
    else if (ch === "—" || ch === "–") out += "-";
    else if (ch === "…") out += "...";
    else out += "?";
  }
  return out + ")";
}

/** Texto del diccionario Info en UTF-16BE con BOM, para admitir acentos. */
function pdfTextString(s: string): string {
  let hex = "FEFF";
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, "0");
  return `<${hex}>`;
}

export function buildPdf(spec: PdfSpec): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length; // número de objeto
  };
  const catalogId = add(""); // se rellena al final
  const pagesId = add("");
  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];

  spec.pages.forEach((page, i) => {
    let stream = "";
    if (page.scanned) {
      stream = "0.85 g 50 80 512 650 re f 0.3 g 80 600 450 40 re f\n";
    } else {
      stream += "BT\n";
      if (page.header) stream += `/F1 9 Tf 1 0 0 1 72 760 Tm ${pdfString(page.header)} Tj\n`;
      let y = 720;
      for (const line of page.lines ?? []) {
        const size = line.size ?? 11;
        y -= (line.gapBefore ?? 0) + size * 1.35;
        stream += `/F1 ${size} Tf 1 0 0 1 72 ${y.toFixed(2)} Tm ${pdfString(line.text)} Tj\n`;
      }
      if (page.pageNumber) stream += `/F1 9 Tf 1 0 0 1 300 40 Tm ${pdfString(String(i + 1))} Tj\n`;
      stream += "ET\n";
    }
    const contentId = add(`<< /Length ${enc.encode(stream).length} >>\nstream\n${stream}endstream`);
    pageIds.push(
      add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`),
    );
  });

  let outlinesRef = "";
  if (spec.outline?.length) {
    const outlinesId = add("");
    const itemIds = spec.outline.map(() => add(""));
    spec.outline.forEach((o, k) => {
      const prev = k > 0 ? ` /Prev ${itemIds[k - 1]} 0 R` : "";
      const next = k < itemIds.length - 1 ? ` /Next ${itemIds[k + 1]} 0 R` : "";
      objects[itemIds[k]! - 1] = `<< /Title ${pdfTextString(o.title)} /Parent ${outlinesId} 0 R${prev}${next} /Dest [${pageIds[o.page]} 0 R /XYZ 0 792 0] >>`;
    });
    objects[outlinesId - 1] = `<< /Type /Outlines /First ${itemIds[0]} 0 R /Last ${itemIds[itemIds.length - 1]} 0 R /Count ${itemIds.length} >>`;
    outlinesRef = ` /Outlines ${outlinesId} 0 R /PageMode /UseOutlines`;
  }

  const lang = spec.lang ? ` /Lang ${pdfString(spec.lang)}` : "";
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R${outlinesRef}${lang} >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((p) => `${p} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const info: string[] = [];
  if (spec.title) info.push(`/Title ${pdfTextString(spec.title)}`);
  if (spec.author) info.push(`/Author ${pdfTextString(spec.author)}`);
  const infoId = add(`<< ${info.join(" ")} /Producer (Libro Vivo pruebas) >>`);

  let out = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
  const parts: Uint8Array[] = [];
  let length = 0;
  const push = (s: string) => {
    // Cabecera binaria en latin1; el resto es ASCII.
    const bytes = Uint8Array.from([...s].map((c) => c.charCodeAt(0) & 0xff));
    parts.push(bytes);
    length += bytes.length;
  };
  push(out);
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(length);
    push(`${i + 1} 0 obj\n${body}\nendobj\n`);
  });
  const xrefAt = length;
  out = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  push(out);
  const all = new Uint8Array(length);
  let p = 0;
  for (const part of parts) {
    all.set(part, p);
    p += part.length;
  }
  return all;
}

/** Envuelve un texto largo en líneas de ~`width` caracteres (para simular un párrafo maquetado). */
export function wrap(text: string, width = 85): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && (cur + " " + w).length > width) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines;
}
