import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const here = path.dirname(fileURLToPath(import.meta.url));

// Un único .env en la raíz del monorepo, compartido con el trabajador.
const rootEnv = path.join(here, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
  {
    key: "Content-Security-Policy",
    // Sin recursos remotos: el contenido del EPUB nunca carga nada externo.
    value: [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "style-src 'self' 'unsafe-inline'",
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  transpilePackages: ["@libro-vivo/core"],
  serverExternalPackages: ["pg", "@aws-sdk/client-s3"],
  outputFileTracingRoot: path.join(here, "../.."),
  // Proyecto Vercel «web»: Root Directory = apps/web (vercel.ts en la raíz solo configura el proyecto del trabajador).
  // En Vercel, el servidor lee el certificado de Supabase con una ruta relativa a la raíz del repositorio
  // (la encuentra por pnpm-workspace.yaml): ambos deben ir dentro de la función.
  outputFileTracingIncludes: {
    "/**": ["../../pnpm-workspace.yaml", "../../certs/prod-ca-2021.crt"],
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
