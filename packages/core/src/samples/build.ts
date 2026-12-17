import { deflateSync } from "node:zlib";
import { strToU8, zipSync, type Zippable } from "fflate";
import { sampleBlocks, type SampleBook } from "./definitions";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(strToU8(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** PNG simple (portada abstracta: cielo, mar y un sol) sin dependencias. */
export function coverPng(bg: [number, number, number], accent: [number, number, number], w = 240, h = 360): Uint8Array {
  const raw = new Uint8Array((w * 3 + 1) * h);
  const cx = w * 0.68;
  const cy = h * 0.32;
  const r = w * 0.14;
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      let c = bg;
      const sea = y > h * 0.62 + Math.sin(x / 14) * 4;
      if (sea) c = [Math.max(0, bg[0] - 18), Math.max(0, bg[1] - 18), Math.max(0, bg[2] - 10)];
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) c = accent;
      const border = x < 8 || y < 8 || x >= w - 8 || y >= h - 8;
      if (border) c = [Math.max(0, bg[0] - 30), Math.max(0, bg[1] - 30), Math.max(0, bg[2] - 30)];
      const i = y * (w * 3 + 1) + 1 + x * 3;
      raw[i] = c[0];
      raw[i + 1] = c[1];
      raw[i + 2] = c[2];
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", new Uint8Array(deflateSync(raw))), chunk("IEND", new Uint8Array())];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const png = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    png.set(p, o);
    o += p.length;
  }
  return png;
}

export interface EpubDoc {
  title: string;
  author?: string;
  language?: string;
  subjects?: string[];
  chapters: Array<{ title?: string; blocks: Array<{ kind: "h" | "p"; text: string }> }>;
  cover?: Uint8Array;
  toc?: "nav" | "ncx" | "none";
  identifier?: string;
}

/** Genera un EPUB 3 válido (mimetype sin comprimir y primero). */
export function buildEpub(doc: EpubDoc): Uint8Array {
  const id = doc.identifier ?? `urn:uuid:libro-vivo-${doc.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const toc = doc.toc ?? "nav";
  const files: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    ),
  };
  const manifest: string[] = [];
  const spine: string[] = [];
  doc.chapters.forEach((ch, i) => {
    const body = ch.blocks.map((b) => (b.kind === "h" ? `<h1>${esc(b.text)}</h1>` : `<p>${esc(b.text)}</p>`)).join("\n");
    files[`OEBPS/text/cap${i + 1}.xhtml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${esc(ch.title ?? doc.title)}</title></head><body>\n${body}\n</body></html>`,
    );
    manifest.push(`<item id="cap${i + 1}" href="text/cap${i + 1}.xhtml" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="cap${i + 1}"/>`);
  });
  if (toc === "nav") {
    const lis = doc.chapters.map((ch, i) => `<li><a href="text/cap${i + 1}.xhtml">${esc(ch.title ?? `Capítulo ${i + 1}`)}</a></li>`).join("");
    files["OEBPS/nav.xhtml"] = strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Índice</title></head><body><nav epub:type="toc"><ol>${lis}</ol></nav></body></html>`,
    );
    manifest.push(`<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`);
  } else if (toc === "ncx") {
    const points = doc.chapters
      .map((ch, i) => `<navPoint id="np${i + 1}" playOrder="${i + 1}"><navLabel><text>${esc(ch.title ?? `Capítulo ${i + 1}`)}</text></navLabel><content src="text/cap${i + 1}.xhtml"/></navPoint>`)
      .join("");
    files["OEBPS/toc.ncx"] = strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${esc(id)}"/></head><docTitle><text>${esc(doc.title)}</text></docTitle><navMap>${points}</navMap></ncx>`,
    );
    manifest.push(`<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`);
  }
  if (doc.cover) {
    files["OEBPS/images/cover.png"] = [doc.cover, { level: 0 }];
    manifest.push(`<item id="cover-image" href="images/cover.png" media-type="image/png" properties="cover-image"/>`);
  }
  const meta = [
    `<dc:identifier id="bookid">${esc(id)}</dc:identifier>`,
    doc.title ? `<dc:title>${esc(doc.title)}</dc:title>` : "",
    doc.author ? `<dc:creator>${esc(doc.author)}</dc:creator>` : "",
    doc.language ? `<dc:language>${esc(doc.language)}</dc:language>` : "",
    ...(doc.subjects ?? []).map((s) => `<dc:subject>${esc(s)}</dc:subject>`),
    `<meta property="dcterms:modified">2026-12-17T00:00:00Z</meta>`,
    doc.cover ? `<meta name="cover" content="cover-image"/>` : "",
  ]
    .filter(Boolean)
    .join("\n    ");
  files["OEBPS/content.opf"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">\n  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n    ${meta}\n  </metadata>\n  <manifest>\n    ${manifest.join("\n    ")}\n  </manifest>\n  <spine${toc === "ncx" ? ' toc="ncx"' : ""}>\n    ${spine.join("\n    ")}\n  </spine>\n</package>`,
  );
  return zipSync(files, { level: 6, mtime: new Date("2026-12-17T00:00:00Z") });
}

export function buildSampleEpub(book: SampleBook): Uint8Array {
  const blocks = sampleBlocks(book);
  return buildEpub({
    title: book.title,
    author: book.author,
    language: book.language,
    subjects: book.subjects,
    toc: book.toc,
    identifier: `urn:libro-vivo:muestra:${book.key}`,
    cover: coverPng(book.cover.bg, book.cover.accent),
    chapters: blocks.map((bs, i) => ({ title: book.chapters[i]!.title.text, blocks: bs.map((b) => ({ kind: b.kind, text: b.text })) })),
  });
}
