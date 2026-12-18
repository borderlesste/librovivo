// Genera los iconos y la pantalla de inicio de Android a partir del logo de Libro Vivo.
// Uso: pnpm --filter @libro-vivo/mobile iconos
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const res = path.join(root, "android/app/src/main/res");
const icono = readFileSync(path.join(root, "assets/icono.svg"));
const frente = readFileSync(path.join(root, "assets/icono-primer-plano.svg"));
const NAVY = "#12233B";

const densidades = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const render = (svg, size) => sharp(svg, { density: Math.max(72, Math.ceil((72 * size) / 108) * 2) }).resize(size, size);
const mask = (size, round) =>
  Buffer.from(
    round
      ? `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`
      : `<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.18}"/></svg>`,
  );

for (const [d, k] of Object.entries(densidades)) {
  const dir = path.join(res, `mipmap-${d}`);
  const legacy = Math.round(48 * k);
  for (const [name, round] of [["ic_launcher.png", false], ["ic_launcher_round.png", true]]) {
    await render(icono, legacy)
      .composite([{ input: mask(legacy, round), blend: "dest-in" }])
      .png()
      .toFile(path.join(dir, name));
  }
  const fg = Math.round(108 * k);
  await render(frente, fg).png().toFile(path.join(dir, "ic_launcher_foreground.png"));
}

// Pantallas de inicio: fondo azul tinta con el libro centrado.
for (const dir of readdirSync(res).filter((n) => n === "drawable" || n.startsWith("drawable-port") || n.startsWith("drawable-land"))) {
  const file = path.join(res, dir, "splash.png");
  let meta;
  try {
    meta = await sharp(file).metadata();
  } catch {
    continue;
  }
  const { width, height } = meta;
  const side = Math.round(Math.min(width, height) * 0.5);
  const logo = await render(frente, side).png().toBuffer();
  await sharp({ create: { width, height, channels: 3, background: NAVY } })
    .composite([{ input: logo, gravity: "center" }])
    .png()
    .toFile(file + ".tmp");
  const { renameSync } = await import("node:fs");
  renameSync(file + ".tmp", file);
}
console.log("Iconos y pantallas de inicio generados.");
