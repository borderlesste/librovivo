import { ADMOB_TEST_BANNER_ID, getConfig, type AppConfig } from "../config";
import { one } from "../db";
import { AppError } from "../errors";
import { recordMetric } from "../metrics";
import type { Ctx } from "./context";

export type Audience = "unknown" | "adult" | "minor";

export interface AdDecision {
  /** Solo se solicita un anuncio si es true. */
  request: boolean;
  mode: "off" | "mock" | "test" | "live";
  /** Siempre no personalizado: no se personaliza por actividad de lectura. */
  personalization: "none";
  /** needs_age: la cuenta aún no indicó su edad; minor: menor de 18, sin anuncios por política. */
  reason: "ads_off" | "needs_age" | "minor" | "ok";
  audience: Audience;
  placement: "library_banner";
  /**
   * Solo para el cliente Android (AdMob nativo, ADS_MODE test o live). null en la web normal o sin AdMob.
   * testing=true → anuncios de prueba (nunca generan ingresos ni tráfico inválido).
   */
  admob: null | { bannerId: string; testing: boolean; testDevices: string[] };
}

/** Configuración de AdMob para el cliente Android según ADS_MODE. */
export function admobConfig(cfg: AppConfig = getConfig()): AdDecision["admob"] {
  const testDevices = cfg.ADMOB_TEST_DEVICES.split(",").map((d) => d.trim()).filter(Boolean);
  if (cfg.ADS_MODE === "test") return { bannerId: ADMOB_TEST_BANNER_ID, testing: true, testDevices };
  if (cfg.ADS_MODE === "live" && cfg.ADMOB_BANNER_ID) return { bannerId: cfg.ADMOB_BANNER_ID, testing: false, testDevices };
  return null;
}

/** Contenido de /app-ads.txt (autoriza a Google a vender el inventario de tu app). null si falta el ID de editor. */
export function appAdsTxt(cfg: AppConfig = getConfig()): string | null {
  if (!cfg.ADMOB_PUBLISHER_ID) return null;
  return `google.com, ${cfg.ADMOB_PUBLISHER_ID}, DIRECT, f08c47fec0942fa0\n`;
}

/**
 * Decide si se pide el anuncio. El anuncio sostiene el servicio gratuito y no se puede apagar
 * (decisión del dueño, 17-12-2026); siempre es no personalizado. Solo no se pide con publicidad
 * desactivada en el servidor o para menores o edad sin confirmar (políticas de anuncios para menores).
 * No se pasa a la red publicitaria ningún dato de la cuenta ni del contenido.
 */
export async function adDecision(ctx: Ctx, accountId: string): Promise<AdDecision> {
  const cfg = getConfig();
  const acc = await one<{ audience: Audience }>(ctx.db, "select audience from accounts where id = $1", [accountId]);
  if (!acc) throw new AppError("unauthorized", "Sesión no válida");
  const base = { mode: cfg.ADS_MODE, personalization: "none" as const, audience: acc.audience, placement: "library_banner" as const, admob: admobConfig(cfg) };
  if (cfg.ADS_MODE === "off") return { ...base, request: false, reason: "ads_off" };
  if (acc.audience === "unknown") return { ...base, request: false, reason: "needs_age" };
  if (acc.audience === "minor") return { ...base, request: false, reason: "minor" };
  return { ...base, request: true, reason: "ok" };
}

/**
 * Guarda la edad declarada. Es un dato, no una preferencia: una vez confirmados los 18 años no se
 * puede volver atrás desde la app (sí pasar de menor a adulto).
 */
export async function setAudience(ctx: Ctx, accountId: string, audience: unknown): Promise<Audience> {
  if (audience !== "adult" && audience !== "minor") throw new AppError("invalid_input", "Indica si tienes 18 años o más.");
  const acc = await one<{ audience: Audience }>(ctx.db, "select audience from accounts where id = $1", [accountId]);
  if (!acc) throw new AppError("unauthorized", "Sesión no válida");
  if (acc.audience === "adult" && audience !== "adult") throw new AppError("invalid_input", "La edad confirmada no se puede cambiar desde la app.");
  await ctx.db.query("update accounts set audience = $2 where id = $1", [accountId, audience]);
  return audience;
}

/** Eventos del banner (carga, demora, sin inventario, error). Solo estado y milisegundos. */
export async function recordAdEvent(state: string, ms: number): Promise<void> {
  const allowed = ["loaded", "no_fill", "error", "timeout", "offline", "not_requested"];
  if (!allowed.includes(state)) return;
  await recordMetric("ads.banner", Math.max(0, Math.min(60_000, ms)), { state, placement: "library_banner" });
}
