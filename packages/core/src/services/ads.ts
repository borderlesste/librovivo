import { getConfig } from "../config";
import { one } from "../db";
import { AppError } from "../errors";
import { recordMetric } from "../metrics";
import type { Ctx } from "./context";

export type AdPrivacy = "unknown" | "non_personalized" | "declined";
export type Audience = "unknown" | "adult" | "minor";

export interface AdDecision {
  /** Solo se solicita un anuncio si es true. */
  request: boolean;
  mode: "off" | "mock";
  /** Siempre no personalizado: no se personaliza por actividad de lectura. */
  personalization: "none";
  reason: "ads_off" | "needs_choice" | "declined" | "minor_or_unknown_audience" | "ok";
  privacy: AdPrivacy;
  audience: Audience;
  placement: "library_banner";
}

/**
 * Decide si se puede pedir un anuncio. Si no hay una modalidad permitida, no se solicita.
 * No se pasa a la red publicitaria ningún dato de la cuenta ni del contenido.
 */
export async function adDecision(ctx: Ctx, accountId: string): Promise<AdDecision> {
  const cfg = getConfig();
  const acc = await one<{ ad_privacy: AdPrivacy; audience: Audience }>(ctx.db, "select ad_privacy, audience from accounts where id = $1", [accountId]);
  if (!acc) throw new AppError("unauthorized", "Sesión no válida");
  const base = { mode: cfg.ADS_MODE, personalization: "none" as const, privacy: acc.ad_privacy, audience: acc.audience, placement: "library_banner" as const };
  if (cfg.ADS_MODE === "off") return { ...base, request: false, reason: "ads_off" };
  // Sin revisión específica de audiencia no se muestran anuncios a menores ni a audiencia desconocida.
  if (acc.audience !== "adult") return { ...base, request: false, reason: "minor_or_unknown_audience" };
  if (acc.ad_privacy === "unknown") return { ...base, request: false, reason: "needs_choice" };
  if (acc.ad_privacy === "declined") return { ...base, request: false, reason: "declined" };
  return { ...base, request: true, reason: "ok" };
}

export async function setAdPreferences(ctx: Ctx, accountId: string, input: { privacy?: AdPrivacy; audience?: Audience }): Promise<void> {
  if (input.privacy && !["non_personalized", "declined", "unknown"].includes(input.privacy)) throw new AppError("invalid_input", "Opción no válida");
  if (input.audience && !["adult", "minor", "unknown"].includes(input.audience)) throw new AppError("invalid_input", "Opción no válida");
  await ctx.db.query(
    "update accounts set ad_privacy = coalesce($2, ad_privacy), audience = coalesce($3, audience) where id = $1",
    [accountId, input.privacy ?? null, input.audience ?? null],
  );
}

/** Eventos del banner (carga, demora, sin inventario, error). Solo estado y milisegundos. */
export async function recordAdEvent(state: string, ms: number): Promise<void> {
  const allowed = ["loaded", "no_fill", "error", "timeout", "offline", "not_requested"];
  if (!allowed.includes(state)) return;
  await recordMetric("ads.banner", Math.max(0, Math.min(60_000, ms)), { state, placement: "library_banner" });
}
