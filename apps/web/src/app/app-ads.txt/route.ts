import { ads } from "@libro-vivo/core";

/**
 * /app-ads.txt: autoriza a Google AdMob a vender el inventario de la app. Debe estar en la raíz del
 * dominio que pongas como «sitio web del desarrollador» en Google Play. Usa ADMOB_PUBLISHER_ID.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const body = ads.appAdsTxt();
  if (!body) return new Response("Falta ADMOB_PUBLISHER_ID en .env\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
