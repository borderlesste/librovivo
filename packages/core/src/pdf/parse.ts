import { AppError } from "../errors";
import { detectLang, normalizeLang } from "../epub/lang";
import { splitLong, type BlockKind, type EpubLimits, type ParsedChapter, type ParsedEpub, type ParsedPassage } from "../epub/parse";

/**
 * Importación de PDF con texto seleccionable (sin OCR, sin escaneos, sin DRM).
 * Reconstruye líneas y párrafos a partir de la posición del texto, quita cabeceras y
 * números de página repetidos y divide en capítulos con los marcadores del PDF o, si no
 * los tiene, con los encabezados que detecta. El resultado tiene la misma forma que un EPUB.
 */

export const PDF_MAX_PAGES = 3000;
/** Páginas por sección cuando el PDF no tiene marcadores ni encabezados reconocibles. */
const PAGES_PER_SECTION = 10;
/** Una página «tiene texto» si aporta al menos estos caracteres visibles. */
const MIN_PAGE_CHARS = 20;

export function isPdf(data: Uint8Array): boolean {
  // La cabecera %PDF- puede ir precedida de basura en los primeros 1024 bytes.
  const head = new TextDecoder("latin1").decode(data.subarray(0, 1024));
  return head.includes("%PDF-");
}

interface Line {
  page: number;
  text: string;
  x: number;
  y: number;
  right: number;
  size: number;
}

interface Block {
  kind: BlockKind;
  text: string;
  page: number;
  size: number;
}

const TERMINAL = /[.!?…:;»"”’)\]]$/;
const CHAPTER_RE =
  /^(cap[ií]tulo|chapter|chapitre|livro|libro|book|parte?|part|partie|pr[oó]logo|prologue|ep[ií]logo|epilogue|introducci[oó]n|introduction|introdu[cç][aã]o|ap[eé]ndice|appendix|annexe|anexo)\b|^[IVXLC]{1,7}\.?$|^\d{1,3}\.?$/i;
const PAGE_NUMBER_RE = /^(?:[-–—]\s*)?(?:p[aá]g(?:ina)?\.?|page|p\.)?\s*(\d{1,4}|[ivxlc]{1,7})(?:\s*(?:\/|de|of|sur)\s*\d{1,4})?(?:\s*[-–—])?$/i;

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

function clean(s: string): string {
  return s.replace(/[\u0000-\u0008\u000b-\u001f\u00ad]/g, "").replace(/[ \t\u00a0]+/g, " ");
}

/** Une líneas de un mismo párrafo, deshaciendo la división de palabras con guion. */
function joinLines(a: string, b: string): string {
  if (/\p{L}-$/u.test(a) && /^\p{Ll}/u.test(b)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

/** Diferencia un título razonable de metadatos basura («Microsoft Word - doc1.docx», «untitled»…). */
function usableTitle(t: string | undefined): string | undefined {
  const s = (t ?? "").replace(/\s+/g, " ").trim();
  if (s.length < 2 || s.length > 200) return undefined;
  if (/^(untitled|sin t[ií]tulo|document\d*|documento\d*|title|t[ií]tulo)$/i.test(s)) return undefined;
  if (/^microsoft (word|powerpoint)|\.(docx?|pdf|odt|rtf|txt|indd|tex|pages)$/i.test(s)) return undefined;
  return s;
}

function titleFromFileName(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const base = name.split(/[\\/]/).pop()!.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  return base.length >= 2 ? base.slice(0, 200) : undefined;
}

async function loadPdfjs() {
  // Carga diferida: solo el trabajador necesita pdf.js (la web nunca lo importa en tiempo de ejecución).
  return import("unpdf");
}

export interface PdfOptions {
  /** Nombre original del archivo, para el título si el PDF no trae uno útil. */
  fileName?: string;
}

export async function parsePdf(data: Uint8Array, limits: EpubLimits & { maxPages?: number }, opts: PdfOptions = {}): Promise<ParsedEpub> {
  if (data.byteLength > limits.maxBytes) throw new AppError("file_too_large", "El archivo supera el tamaño máximo permitido.");
  if (!isPdf(data)) throw new AppError("invalid_pdf", "El archivo no es un PDF válido.");

  const { getDocumentProxy } = await loadPdfjs();
  let doc: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    // Copia: pdf.js se queda con el búfer y lo transfiere.
    doc = await getDocumentProxy(new Uint8Array(data), { isEvalSupported: false, stopAtErrors: false, verbosity: 0 } as any);
  } catch (err: any) {
    if (err?.name === "PasswordException") throw new AppError("pdf_protected", "El PDF está protegido con contraseña.");
    throw new AppError("invalid_pdf", "El archivo no es un PDF válido.");
  }

  try {
    // Sin DRM: un PDF que prohíbe copiar el texto se trata como protegido.
    const perms = await doc.getPermissions().catch(() => null);
    const COPY = 0x10;
    const allowed: Iterable<number> | null = perms as any;
    if (allowed && ![...allowed].includes(COPY)) throw new AppError("pdf_protected", "El PDF no permite copiar su texto (protegido).");

    const maxPages = limits.maxPages ?? PDF_MAX_PAGES;
    if (doc.numPages > maxPages) throw new AppError("too_many_pages", `El PDF tiene más de ${maxPages} páginas.`);

    // 1) Líneas por página.
    const pages: Line[][] = [];
    let visible = 0;
    let letters = 0;
    let bad = 0;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const lines: Line[] = [];
      let cur: Line | null = null;
      let lastEnd = 0;
      let lastStr = "";
      for (const it of tc.items as any[]) {
        if (typeof it?.str !== "string") continue;
        const t: number[] = it.transform ?? [1, 0, 0, 1, 0, 0];
        const size = Math.hypot(t[2]!, t[3]!) || it.height || 10;
        const x = t[4]!;
        const y = t[5]!;
        const str = clean(it.str);
        if (str !== "") {
          if (cur && Math.abs(y - cur.y) <= size * 0.4 && x >= lastEnd - size * 2) {
            const gap = x - lastEnd;
            if (gap > size * 0.15 && !lastStr.endsWith(" ") && !str.startsWith(" ")) cur.text += " ";
            cur.text += str;
            cur.size = Math.max(cur.size, size);
          } else {
            if (cur) lines.push(cur);
            cur = { page: p - 1, text: str, x, y, right: x, size };
          }
          lastEnd = x + (it.width ?? 0);
          cur.right = Math.max(cur.right, lastEnd);
          lastStr = str;
        }
        if (it.hasEOL && cur) {
          lines.push(cur);
          cur = null;
        }
      }
      if (cur) lines.push(cur);
      const kept = lines.map((l) => ({ ...l, text: l.text.trim() })).filter((l) => l.text);
      for (const l of kept) {
        const chars = l.text.replace(/\s/g, "");
        visible += chars.length;
        letters += (chars.match(/\p{L}/gu) ?? []).length;
        bad += (chars.match(/[\uFFFD\uE000-\uF8FF]/g) ?? []).length;
      }
      pages.push(kept);
      page.cleanup();
    }

    // 2) Sin texto seleccionable (escaneo) o texto ilegible (fuentes sin mapa Unicode).
    const pagesWithText = pages.filter((ls) => ls.reduce((n, l) => n + l.text.replace(/\s/g, "").length, 0) >= MIN_PAGE_CHARS).length;
    if (visible < 200 || pagesWithText === 0 || pagesWithText / pages.length < 0.5) {
      throw new AppError("pdf_no_text", "El PDF no tiene texto seleccionable (parece escaneado).");
    }
    if (letters / visible < 0.5 || bad / visible > 0.05) {
      throw new AppError("pdf_no_text", "El texto del PDF no se puede leer correctamente.");
    }

    // 3) Medidas del cuerpo de texto.
    const sizeWeight = new Map<number, number>();
    for (const ls of pages) for (const l of ls) sizeWeight.set(Math.round(l.size * 2) / 2, (sizeWeight.get(Math.round(l.size * 2) / 2) ?? 0) + l.text.length);
    const bodySize = [...sizeWeight.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    const spacings: number[] = [];
    for (const ls of pages) {
      for (let i = 1; i < ls.length; i++) {
        const a = ls[i - 1]!;
        const b = ls[i]!;
        const dy = a.y - b.y;
        if (dy > 0 && Math.abs(a.size - bodySize) < 0.6 && Math.abs(b.size - bodySize) < 0.6) spacings.push(dy);
      }
    }
    const lineSpacing = median(spacings) || bodySize * 1.3;

    // 4) Cabeceras, pies y números de página.
    const norm = (s: string) => s.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
    const edgeCount = new Map<string, number>();
    const edges = (ls: Line[]) => {
      const out = new Set<number>();
      for (const i of [0, 1, ls.length - 2, ls.length - 1]) if (i >= 0 && i < ls.length) out.add(i);
      return [...out];
    };
    for (const ls of pages) {
      const seen = new Set<string>();
      for (const i of edges(ls)) {
        const l = ls[i]!;
        if (l.size > bodySize * 1.05) continue;
        const k = norm(l.text);
        if (!seen.has(k)) {
          seen.add(k);
          edgeCount.set(k, (edgeCount.get(k) ?? 0) + 1);
        }
      }
    }
    const repeatMin = pages.length >= 5 ? Math.max(3, Math.ceil(pages.length * 0.3)) : Math.max(2, pages.length);
    for (let p = 0; p < pages.length; p++) {
      const ls = pages[p]!;
      const drop = new Set<number>();
      for (const i of edges(ls)) {
        const l = ls[i]!;
        if (l.size > bodySize * 1.05) continue;
        if (PAGE_NUMBER_RE.test(l.text)) drop.add(i);
        else if ((edgeCount.get(norm(l.text)) ?? 0) >= repeatMin && l.text.length <= 120) {
          // Una cabecera o un pie quedan separados del cuerpo; una línea de texto normal, no.
          const inner = i < ls.length / 2 ? ls[i + 1] : ls[i - 1];
          const gap = inner ? Math.abs(l.y - inner.y) : Infinity;
          if (gap > lineSpacing * 1.6) drop.add(i);
        }
      }
      if (drop.size) pages[p] = ls.filter((_, i) => !drop.has(i));
    }

    // 5) Párrafos y encabezados.
    const blocks: Block[] = [];
    for (const ls of pages) {
      const bodyLines = ls.filter((l) => Math.abs(l.size - bodySize) < 0.6);
      const left = bodyLines.length ? median(bodyLines.map((l) => l.x)) : 0;
      const fullWidth = bodyLines.length ? Math.max(...bodyLines.map((l) => l.right)) - left : 0;
      let cur: Block | null = null;
      let prev: Line | null = null;
      for (const l of ls) {
        const heading = l.size >= bodySize * 1.2 && l.text.length <= 150;
        const kind: BlockKind = heading ? "h" : "p";
        let breakHere = !cur || !prev || cur.kind !== kind;
        if (!breakHere && prev && cur) {
          const dy = prev.y - l.y;
          if (dy <= 0 || dy > Math.max(lineSpacing, prev.size) * 1.45) breakHere = true;
          else if (Math.abs(l.size - prev.size) > prev.size * 0.15) breakHere = true;
          else if (kind === "p" && TERMINAL.test(prev.text)) {
            const shortPrev = fullWidth > 0 && prev.right - left < fullWidth * 0.8;
            const indented = l.x > left + bodySize * 0.8;
            if (shortPrev || indented) breakHere = true;
          }
        }
        if (breakHere) {
          if (cur) blocks.push(cur);
          cur = { kind, text: l.text, page: l.page, size: l.size };
        } else cur!.text = joinLines(cur!.text, l.text);
        prev = l;
      }
      if (cur) blocks.push(cur);
    }

    // Un párrafo que sigue en la página siguiente se une al anterior.
    const merged: Block[] = [];
    for (const b of blocks) {
      const last = merged[merged.length - 1];
      if (last && last.kind === "p" && b.kind === "p" && b.page === last.page + 1 && !TERMINAL.test(last.text) && /^\p{Ll}/u.test(b.text)) {
        last.text = joinLines(last.text, b.text);
      } else merged.push({ ...b });
    }
    if (merged.length === 0) throw new AppError("pdf_no_text", "El PDF no tiene texto seleccionable.");

    // 6) Capítulos.
    const starts = await chapterStarts(doc, merged);

    // 7) Pasajes (mismo formato que los EPUB).
    const chapters: ParsedChapter[] = [];
    const passages: ParsedPassage[] = [];
    let offset = 0;
    for (let c = 0; c < starts.length; c++) {
      const from = starts[c]!.block;
      const to = c + 1 < starts.length ? starts[c + 1]!.block : merged.length;
      if (to <= from) continue;
      const idx = chapters.length;
      const chStart = offset;
      let count = 0;
      for (const b of merged.slice(from, to)) {
        for (const piece of splitLong(b.text)) {
          passages.push({ idx: passages.length, chapterIdx: idx, anchor: `c${idx}-p${count++}`, kind: b.kind, text: piece, start: offset, end: offset + piece.length });
          offset += piece.length;
          if (offset > limits.maxTextChars) throw new AppError("too_much_text", "El libro supera la longitud de texto admitida.");
        }
      }
      const title = (starts[c]!.title ?? merged.slice(from, to).find((b) => b.kind === "h")?.text ?? `Sección ${idx + 1}`).slice(0, 200);
      chapters.push({ idx, title, start: chStart, end: offset });
    }

    const meta = await doc.getMetadata().catch(() => ({ info: {} as any }));
    const info: any = meta?.info ?? {};
    const pdfLang = normalizeLang(typeof info.Language === "string" ? info.Language : undefined);
    let language = pdfLang;
    let languageSource: ParsedEpub["languageSource"] = pdfLang ? "detected" : undefined;
    if (!language) {
      language = detectLang(passages.slice(0, 200).map((p) => p.text).join(" "));
      if (language) languageSource = "detected";
    }
    const author = typeof info.Author === "string" && info.Author.trim() ? info.Author.replace(/\s+/g, " ").trim().slice(0, 300) : undefined;
    const subjects = [info.Subject, info.Keywords]
      .filter((s): s is string => typeof s === "string" && !!s.trim())
      .flatMap((s) => s.split(/[;,]/))
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    const title = usableTitle(info.Title) ?? titleFromFileName(opts.fileName) ?? merged.find((b) => b.kind === "h")?.text.slice(0, 200) ?? "Sin título";

    return {
      format: "pdf",
      title,
      author,
      language,
      languageSource,
      subjects,
      chapters,
      passages,
      totalChars: offset,
      hadToc: starts.some((s) => s.fromOutline),
    };
  } finally {
    const d: any = doc;
    await Promise.resolve(d.loadingTask?.destroy?.() ?? d.cleanup?.()).catch(() => undefined);
  }
}

interface ChapterStart {
  block: number;
  title?: string;
  fromOutline?: boolean;
}

const simplify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

async function chapterStarts(doc: any, blocks: Block[]): Promise<ChapterStart[]> {
  // a) Marcadores del PDF.
  const fromOutline = await outlineStarts(doc, blocks).catch(() => [] as ChapterStart[]);
  if (fromOutline.length >= 1) return fromOutline;

  // b) Encabezados con forma de capítulo («Capítulo 3», «Chapter IV»…).
  const heads = blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.kind === "h");
  let chosen = heads.filter(({ b }) => CHAPTER_RE.test(b.text));
  if (chosen.length < 2) {
    // c) El nivel de encabezado más grande, si se repite de forma razonable.
    const top = Math.max(0, ...heads.map(({ b }) => b.size));
    chosen = heads.filter(({ b }) => b.size >= top * 0.95);
  }
  if (chosen.length >= 2 && chosen.length <= 500) {
    // Encabezados de varias líneas seguidas cuentan como uno.
    const starts: ChapterStart[] = [];
    for (const { i } of chosen) {
      if (starts.length && i === starts[starts.length - 1]!.block + 1 && blocks[i - 1]!.kind === "h") continue;
      starts.push({ block: i });
    }
    if (starts[0]!.block > 0) starts.unshift({ block: 0 });
    return starts;
  }

  // d) Secciones por páginas.
  const starts: ChapterStart[] = [];
  let section = -1;
  blocks.forEach((b, i) => {
    const s = Math.floor(b.page / PAGES_PER_SECTION);
    if (s !== section) {
      section = s;
      starts.push({ block: i, title: `Páginas ${b.page + 1}–${Math.min((s + 1) * PAGES_PER_SECTION, lastPage(blocks) + 1)}` });
    }
  });
  return starts;
}

const lastPage = (blocks: Block[]) => blocks[blocks.length - 1]!.page;

async function outlineStarts(doc: any, blocks: Block[]): Promise<ChapterStart[]> {
  const outline: any[] | null = await doc.getOutline();
  if (!outline?.length) return [];
  let items = outline;
  // Un único marcador raíz (el título del libro) con hijos: los capítulos son los hijos.
  if (items.length === 1 && items[0]?.items?.length) items = items[0].items;
  const entries: Array<{ title: string; page: number }> = [];
  for (const it of items) {
    let dest = it?.dest;
    if (typeof dest === "string") dest = await doc.getDestination(dest).catch(() => null);
    if (!Array.isArray(dest) || dest.length === 0) continue;
    const ref = dest[0];
    const page = typeof ref === "number" ? ref : await doc.getPageIndex(ref).catch(() => -1);
    const title = String(it?.title ?? "").replace(/\s+/g, " ").trim();
    if (page >= 0 && title) entries.push({ title, page });
  }
  if (entries.length === 0) return [];
  entries.sort((a, b) => a.page - b.page);

  const starts: ChapterStart[] = [];
  for (const e of entries) {
    const minBlock = starts.length ? starts[starts.length - 1]!.block + 1 : 0;
    // Primero, un encabezado en esa página que coincida con el marcador; si no, el primer bloque de la página.
    const want = simplify(e.title);
    let at = blocks.findIndex((b, i) => i >= minBlock && b.page === e.page && b.kind === "h" && want && simplify(b.text).startsWith(want.slice(0, 40)));
    if (at < 0) at = blocks.findIndex((b, i) => i >= minBlock && b.page >= e.page);
    if (at < 0) continue;
    if (starts.length && starts[starts.length - 1]!.block === at) {
      starts[starts.length - 1]!.title = e.title; // dos marcadores en el mismo sitio: gana el último
      continue;
    }
    starts.push({ block: at, title: e.title, fromOutline: true });
  }
  if (starts.length === 0) return [];
  // Lo anterior al primer marcador (portadilla, créditos) es su propia sección.
  if (starts[0]!.block > 0) starts.unshift({ block: 0 });
  return starts;
}
