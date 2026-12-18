import { unzipSync, type UnzipFileInfo } from "fflate";
import { XMLParser } from "fast-xml-parser";
import { Parser } from "htmlparser2";
import { AppError } from "../errors";
import { detectLang, normalizeLang } from "./lang";

export interface EpubLimits {
  maxBytes: number;
  maxUncompressedBytes: number;
  maxFiles: number;
  maxTextChars: number;
}

export type BlockKind = "h" | "p" | "li" | "quote";

export interface ParsedPassage {
  idx: number;
  chapterIdx: number;
  anchor: string;
  kind: BlockKind;
  text: string;
  start: number;
  end: number;
}

export interface ParsedChapter {
  idx: number;
  title: string;
  start: number;
  end: number;
}

export interface ParsedEpub {
  /** Formato del archivo original. */
  format?: "epub" | "pdf";
  title: string;
  author?: string;
  language?: string;
  languageSource?: "epub" | "detected";
  subjects: string[];
  cover?: { bytes: Uint8Array; mime: string };
  chapters: ParsedChapter[];
  passages: ParsedPassage[];
  totalChars: number;
  hadToc: boolean;
}

const MAX_PASSAGE_CHARS = 1200;
const DRM_EXEMPT_ALGORITHMS = new Set([
  "http://www.idpf.org/2008/embedding", // ofuscación de fuentes IDPF
  "http://ns.adobe.com/pdf/enc#RC", // ofuscación de fuentes Adobe
]);

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  textNodeName: "#text",
  isArray: (name) => ["item", "itemref", "creator", "subject", "language", "title", "meta", "navPoint", "rootfile", "EncryptedData", "reference"].includes(name),
});

const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const textOf = (v: unknown): string => {
  if (v === undefined || v === null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v).trim();
  if (typeof v === "object" && "#text" in (v as any)) return String((v as any)["#text"]).trim();
  return "";
};

function invalid(message: string): never {
  throw new AppError("invalid_epub", message);
}

function resolveHref(baseFile: string, href: string): string {
  const clean = decodeURIComponent(href.split("#")[0] ?? "");
  const baseParts = baseFile.split("/").slice(0, -1);
  for (const part of clean.split("/")) {
    if (part === "..") baseParts.pop();
    else if (part !== "." && part !== "") baseParts.push(part);
  }
  return baseParts.join("/");
}

function decode(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const enc = /encoding=["']([^"']+)["']/i.exec(head)?.[1]?.toLowerCase();
  try {
    return new TextDecoder(enc && enc !== "utf-8" ? enc : "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** Lee el directorio central sin descomprimir y valida límites antes de extraer nada. */
function listEntries(data: Uint8Array, limits: EpubLimits): UnzipFileInfo[] {
  const infos: UnzipFileInfo[] = [];
  try {
    unzipSync(data, {
      filter: (info) => {
        infos.push(info);
        return false;
      },
    });
  } catch {
    invalid("El archivo no es un ZIP/EPUB válido.");
  }
  if (infos.length === 0) invalid("El archivo está vacío.");
  if (infos.length > limits.maxFiles) throw new AppError("too_many_files", "El EPUB contiene demasiados archivos.");
  const total = infos.reduce((n, i) => n + i.originalSize, 0);
  if (total > limits.maxUncompressedBytes) throw new AppError("file_too_large", "El EPUB descomprimido supera el límite permitido.");
  for (const i of infos) {
    if (i.name.includes("..") || i.name.startsWith("/")) invalid("El EPUB contiene rutas no válidas.");
  }
  return infos;
}

function extract(data: Uint8Array, names: Set<string>, limits: EpubLimits): Map<string, Uint8Array> {
  let out: Record<string, Uint8Array>;
  try {
    out = unzipSync(data, { filter: (info) => names.has(info.name) });
  } catch {
    invalid("No se pudo descomprimir el EPUB.");
  }
  let total = 0;
  const map = new Map<string, Uint8Array>();
  for (const [k, v] of Object.entries(out)) {
    total += v.byteLength;
    if (total > limits.maxUncompressedBytes) throw new AppError("file_too_large", "El EPUB descomprimido supera el límite permitido.");
    map.set(k, v);
  }
  return map;
}

export interface RawBlock {
  kind: BlockKind;
  text: string;
}

const BLOCK_TAGS = new Set(["p", "div", "section", "article", "li", "blockquote", "pre", "dd", "dt", "td", "th", "figcaption", "aside", "header", "footer", "body", "tr", "caption"]);
const HEADING = /^h[1-6]$/;
const SKIP_TAGS = new Set(["script", "style", "head", "title", "svg", "math", "noscript", "template", "iframe", "object", "audio", "video"]);

/** Convierte XHTML en bloques de texto plano. Nunca se conserva marcado, scripts ni recursos remotos. */
export function xhtmlToBlocks(html: string): RawBlock[] {
  const blocks: RawBlock[] = [];
  const stack: string[] = [];
  let skipDepth = 0;
  let buf = "";
  const kindFor = (): BlockKind => {
    for (let i = stack.length - 1; i >= 0; i--) {
      const t = stack[i]!;
      if (HEADING.test(t)) return "h";
      if (t === "li" || t === "dd" || t === "dt") return "li";
      if (t === "blockquote") return "quote";
    }
    return "p";
  };
  const flush = () => {
    const text = buf
      .replace(/[ \t\r\f\v\u00a0]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{2,}/g, "\n")
      .trim();
    if (text) blocks.push({ kind: kindFor(), text });
    buf = "";
  };
  const parser = new Parser(
    {
      onopentag(name) {
        const n = name.toLowerCase();
        if (skipDepth > 0 || SKIP_TAGS.has(n)) {
          skipDepth++;
          return;
        }
        if (BLOCK_TAGS.has(n) || HEADING.test(n)) flush();
        if (n === "br") buf += "\n";
        stack.push(n);
      },
      ontext(text) {
        if (skipDepth > 0) return;
        buf += text.replace(/\s+/g, (m) => (m.includes("\n") && buf.endsWith("\n") ? "" : " "));
      },
      onclosetag(name) {
        const n = name.toLowerCase();
        if (skipDepth > 0) {
          skipDepth--;
          return;
        }
        if (BLOCK_TAGS.has(n) || HEADING.test(n)) flush();
        // Cierra hasta la etiqueta correspondiente (tolera XHTML mal anidado).
        const at = stack.lastIndexOf(n);
        if (at >= 0) stack.length = at;
      },
    },
    { decodeEntities: true, lowerCaseTags: true, recognizeSelfClosing: true },
  );
  parser.write(html);
  parser.end();
  flush();
  // "br" dentro de bloques se mantiene como salto de línea; el resto, espacio.
  return blocks;
}

export function splitLong(text: string): string[] {
  if (text.length <= MAX_PASSAGE_CHARS) return [text];
  const sentences = text.match(/[^.!?…]+[.!?…]+["»”’)]*\s*|[^.!?…]+$/g) ?? [text];
  const parts: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && (cur + s).length > MAX_PASSAGE_CHARS) {
      parts.push(cur.trim());
      cur = "";
    }
    if (s.length > MAX_PASSAGE_CHARS) {
      for (let i = 0; i < s.length; i += MAX_PASSAGE_CHARS) parts.push(s.slice(i, i + MAX_PASSAGE_CHARS).trim());
    } else cur += s;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.filter(Boolean);
}

interface TocEntry {
  label: string;
  file: string;
}

function parseNav(html: string, navFile: string): TocEntry[] {
  // Lee el primer <nav epub:type="toc"> (o el primer <nav> si no hay tipo).
  const entries: TocEntry[] = [];
  let inToc = false;
  let navDepth = 0;
  let sawTypedToc = /epub:type\s*=\s*["'][^"']*\btoc\b/i.test(html);
  let currentHref: string | null = null;
  let label = "";
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (name === "nav") {
          const type = attrs["epub:type"] ?? attrs["type"] ?? "";
          if (!inToc && entries.length === 0 && (!sawTypedToc || /\btoc\b/.test(type))) {
            inToc = true;
            navDepth = 1;
            return;
          }
          if (inToc) navDepth++;
        }
        if (inToc && name === "a" && attrs.href) {
          currentHref = attrs.href;
          label = "";
        }
      },
      ontext(t) {
        if (currentHref !== null) label += t;
      },
      onclosetag(name) {
        if (inToc && name === "a" && currentHref !== null) {
          const l = label.replace(/\s+/g, " ").trim();
          if (l) entries.push({ label: l, file: resolveHref(navFile, currentHref) });
          currentHref = null;
        }
        if (inToc && name === "nav") {
          navDepth--;
          if (navDepth === 0) inToc = false;
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(html);
  parser.end();
  return entries;
}

function parseNcx(content: string, ncxFile: string): TocEntry[] {
  const doc = xml.parse(content);
  const out: TocEntry[] = [];
  const walk = (points: any[]) => {
    for (const p of points) {
      const label = textOf(p?.navLabel?.text);
      const src = p?.content?.["@src"];
      if (label && src) out.push({ label, file: resolveHref(ncxFile, src) });
      walk(asArray(p?.navPoint));
    }
  };
  walk(asArray(doc?.ncx?.navMap?.navPoint));
  return out;
}

export function parseEpub(data: Uint8Array, limits: EpubLimits): ParsedEpub {
  if (data.byteLength > limits.maxBytes) throw new AppError("file_too_large", "El archivo supera el tamaño máximo permitido.");
  if (data.byteLength < 22 || data[0] !== 0x50 || data[1] !== 0x4b) invalid("El archivo no es un EPUB (ZIP) válido.");

  const infos = listEntries(data, limits);
  const names = new Set(infos.map((i) => i.name));
  if (names.has("META-INF/rights.xml")) throw new AppError("drm_protected", "El EPUB tiene DRM y no se puede importar.");
  if (!names.has("META-INF/container.xml")) invalid("Falta META-INF/container.xml: no es un EPUB válido.");

  const meta = extract(data, new Set(["META-INF/container.xml", "META-INF/encryption.xml", "mimetype"]), limits);
  const mimetype = meta.get("mimetype");
  if (mimetype && !decode(mimetype).trim().startsWith("application/epub+zip")) invalid("El tipo del archivo no es EPUB.");

  const enc = meta.get("META-INF/encryption.xml");
  if (enc) {
    const doc = xml.parse(decode(enc));
    const encrypted = asArray<any>(doc?.encryption?.EncryptedData);
    const drm = encrypted.some((e) => !DRM_EXEMPT_ALGORITHMS.has(e?.EncryptionMethod?.["@Algorithm"]));
    if (drm) throw new AppError("drm_protected", "El EPUB tiene contenido cifrado (DRM) y no se puede importar.");
  }

  const container = xml.parse(decode(meta.get("META-INF/container.xml")!));
  const rootfiles = asArray<any>(container?.container?.rootfiles?.rootfile);
  const opfPath: string | undefined = rootfiles.find((r) => (r?.["@media-type"] ?? "").includes("oebps-package"))?.["@full-path"] ?? rootfiles[0]?.["@full-path"];
  if (!opfPath || !names.has(opfPath)) invalid("No se encontró el paquete OPF del EPUB.");

  const opfBytes = extract(data, new Set([opfPath]), limits).get(opfPath)!;
  const opf = xml.parse(decode(opfBytes))?.package;
  if (!opf) invalid("El paquete OPF no es válido.");

  const md = opf.metadata ?? {};
  const title = asArray(md.title).map(textOf).find(Boolean) ?? "";
  const author = asArray(md.creator).map(textOf).filter(Boolean).join(", ") || undefined;
  const epubLang = normalizeLang(asArray(md.language).map(textOf).find(Boolean));
  const subjects = asArray(md.subject).map(textOf).filter(Boolean);

  const manifest = new Map<string, { href: string; type: string; props: string }>();
  for (const it of asArray<any>(opf.manifest?.item)) {
    if (!it?.["@id"] || !it?.["@href"]) continue;
    manifest.set(it["@id"], { href: resolveHref(opfPath, it["@href"]), type: it["@media-type"] ?? "", props: it["@properties"] ?? "" });
  }
  const spine = asArray<any>(opf.spine?.itemref)
    .filter((r) => r?.["@linear"] !== "no")
    .map((r) => manifest.get(r?.["@idref"]))
    .filter((m): m is { href: string; type: string; props: string } => !!m && /html|xml/.test(m.type) && names.has(m.href));
  if (spine.length === 0) invalid("El EPUB no tiene un orden de lectura con contenido.");

  // Portada
  let coverItem = [...manifest.values()].find((m) => m.props.split(/\s+/).includes("cover-image"));
  if (!coverItem) {
    const coverId = asArray<any>(md.meta).find((m) => m?.["@name"] === "cover")?.["@content"];
    if (coverId) coverItem = manifest.get(coverId);
  }
  if (coverItem && !/^image\/(png|jpeg|gif|webp)$/.test(coverItem.type)) coverItem = undefined;

  const navItem = [...manifest.values()].find((m) => m.props.split(/\s+/).includes("nav"));
  const ncxItem = manifest.get(opf.spine?.["@toc"] ?? "") ?? [...manifest.values()].find((m) => m.type === "application/x-dtbncx+xml");

  const wanted = new Set<string>(spine.map((s) => s.href));
  if (coverItem && names.has(coverItem.href)) wanted.add(coverItem.href);
  if (navItem && names.has(navItem.href)) wanted.add(navItem.href);
  if (ncxItem && names.has(ncxItem.href)) wanted.add(ncxItem.href);
  const files = extract(data, wanted, limits);

  let toc: TocEntry[] = [];
  if (navItem && files.has(navItem.href)) toc = parseNav(decode(files.get(navItem.href)!), navItem.href);
  if (toc.length === 0 && ncxItem && files.has(ncxItem.href)) toc = parseNcx(decode(files.get(ncxItem.href)!), ncxItem.href);
  const tocByFile = new Map<string, string>();
  for (const e of toc) if (!tocByFile.has(e.file)) tocByFile.set(e.file, e.label);
  const hadToc = tocByFile.size > 0;

  // Construye capítulos en el mismo orden del spine.
  const chapters: ParsedChapter[] = [];
  const passages: ParsedPassage[] = [];
  let offset = 0;
  let current: { title: string; start: number; idx: number; count: number } | null = null;
  const closeChapter = () => {
    if (current && offset > current.start) chapters.push({ idx: current.idx, title: current.title, start: current.start, end: offset });
  };

  for (const item of spine) {
    // El documento de navegación en el spine no aporta texto de lectura.
    if (navItem && item.href === navItem.href) continue;
    const blocks = xhtmlToBlocks(decode(files.get(item.href)!));
    if (blocks.length === 0) continue;
    const tocLabel = tocByFile.get(item.href);
    const startsNew = !current || !hadToc || tocLabel !== undefined;
    if (startsNew) {
      closeChapter();
      const idx = chapters.length;
      const firstHeading = blocks.find((b) => b.kind === "h")?.text;
      current = { idx, title: (tocLabel ?? firstHeading ?? `Sección ${idx + 1}`).slice(0, 200), start: offset, count: 0 };
    }
    for (const b of blocks) {
      for (const piece of splitLong(b.text)) {
        const idx = passages.length;
        const pIdxInChapter = current!.count++;
        passages.push({
          idx,
          chapterIdx: current!.idx,
          anchor: `c${current!.idx}-p${pIdxInChapter}`,
          kind: b.kind,
          text: piece,
          start: offset,
          end: offset + piece.length,
        });
        offset += piece.length;
        if (offset > limits.maxTextChars) throw new AppError("too_much_text", "El libro supera la longitud de texto admitida.");
      }
    }
  }
  closeChapter();

  if (passages.length === 0 || offset === 0) throw new AppError("no_text", "No se encontró texto extraíble en el EPUB.");

  let language = epubLang;
  let languageSource: ParsedEpub["languageSource"] = epubLang ? "epub" : undefined;
  if (!language) {
    language = detectLang(passages.slice(0, 200).map((p) => p.text).join(" "));
    if (language) languageSource = "detected";
  }

  const cover = coverItem && files.get(coverItem.href) ? { bytes: files.get(coverItem.href)!, mime: coverItem.type } : undefined;
  return {
    format: "epub",
    title: title || "Sin título",
    author,
    language,
    languageSource,
    subjects,
    cover,
    chapters,
    passages,
    totalChars: offset,
    hadToc,
  };
}
