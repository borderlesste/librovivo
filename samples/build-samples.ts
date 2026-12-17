/**
 * Genera los dos EPUB ficticios de demostración en samples/:
 *  - la-isla-de-los-faros.epub (ficción, original en inglés, EPUB 3 con nav)
 *  - tu-primer-huerto.epub (manual, original en portugués de Brasil, índice NCX)
 * Uso: pnpm samples:build
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSampleEpub } from "../packages/core/src/samples/build";
import { HUERTO, ISLA } from "../packages/core/src/samples/definitions";

const here = path.dirname(fileURLToPath(import.meta.url));
for (const [file, book] of [
  ["la-isla-de-los-faros.epub", ISLA],
  ["tu-primer-huerto.epub", HUERTO],
] as const) {
  const bytes = buildSampleEpub(book);
  writeFileSync(path.join(here, file), bytes);
  console.log(`${file}: ${bytes.byteLength} bytes`);
}
