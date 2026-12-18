import { readFileSync } from "node:fs";
import path from "node:path";
import type { CapacitorConfig } from "@capacitor/cli";

/** LV_APP_URL desde el entorno o, si no, desde el .env de la raíz del repositorio. */
function appUrl(): string | undefined {
  if (process.env.LV_APP_URL?.trim()) return process.env.LV_APP_URL.trim();
  try {
    const env = readFileSync(path.resolve(__dirname, "../../.env"), "utf8");
    const line = env.split(/\r?\n/).find((l) => /^\s*LV_APP_URL\s*=/.test(l));
    const v = line?.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
    return v || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Cliente Android de Libro Vivo. La app es la web de Next.js (lector, IA, cuentas): el contenedor la carga
 * desde LV_APP_URL (en el .env de la raíz). Para probar en tu red local: LV_APP_URL=http://IP-DE-TU-PC:3000
 * y APP_BASE_URL con el mismo valor.
 * En producción debe ser una URL https.
 */
const url = appUrl();

const config: CapacitorConfig = {
  appId: "com.nexovax.librovivo",
  appName: "Libro Vivo",
  // Página local de respaldo (sin conexión o sin LV_APP_URL).
  webDir: "www",
  server: url
    ? {
        url,
        cleartext: url.startsWith("http:"),
        androidScheme: "https",
      }
    : { androidScheme: "https" },
  android: {
    allowMixedContent: false,
    backgroundColor: "#13233d",
  },
};

export default config;
