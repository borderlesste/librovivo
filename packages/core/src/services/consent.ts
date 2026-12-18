import { getConfig } from "../config";
import { one } from "../db";
import { AppError } from "../errors";
import { isAutoRoute } from "../ai/freeai";
import { recordMetric } from "../metrics";
import type { Ctx } from "./context";

/** Aviso que acepta el usuario (sección 8 revisada). Si cambia, cambia AI_CONSENT_VERSION. */
export const AI_CONSENT_POINTS = [
  "Para responder preguntas, explicar pasajes, traducir y crear actividades sobre tus libros, Libro Vivo envía solo los fragmentos necesarios a FreeAI (freeai.com).",
  "FreeAI elige automáticamente el modelo que responde y puede cambiarlo; ese proveedor recibe los fragmentos y algunos proveedores pueden usarlos para entrenar sus modelos.",
  "FreeAI no publica términos de servicio. No se envían tu correo, tu nombre ni el archivo completo.",
  "Las respuestas pueden contener errores: el pasaje original siempre se conserva y se enlaza.",
  "Puedes retirar este consentimiento en Ajustes cuando quieras; tu biblioteca y tu lectura seguirán funcionando sin IA.",
];

export interface ConsentDto {
  /** Hace falta consentimiento para usar IA con libros propios en esta configuración. */
  required: boolean;
  given: boolean;
  givenAt: string | null;
  version: string;
  provider: "freeai" | null;
  routing: "auto" | "fixed" | null;
  points: string[];
}

export async function getAiConsent(ctx: Ctx, accountId: string): Promise<ConsentDto> {
  const cfg = getConfig();
  const row = await one<{ at: Date | null; v: string | null }>(ctx.db, "select ai_consent_at as at, ai_consent_version as v from accounts where id = $1", [accountId]);
  if (!row) throw new AppError("unauthorized", "Sesión no válida");
  const freeai = cfg.AI_TEXT_PROVIDER === "freeai";
  const given = !!row.at && row.v === cfg.AI_CONSENT_VERSION;
  return {
    required: cfg.AI_REAL_BOOKS_ENABLED && freeai,
    given,
    givenAt: given && row.at ? new Date(row.at).toISOString() : null,
    version: cfg.AI_CONSENT_VERSION,
    provider: freeai ? "freeai" : null,
    routing: freeai ? (isAutoRoute(cfg.FREEAI_TEXT_MODEL ?? "") ? "auto" : "fixed") : null,
    points: AI_CONSENT_POINTS,
  };
}

/** Consentimiento explícito: acepta el aviso vigente y confirma tener al menos 13 años (requisito de FreeAI). */
export async function giveAiConsent(ctx: Ctx, accountId: string, input: { accepted: boolean; ageConfirmed: boolean }): Promise<ConsentDto> {
  if (input.accepted !== true) throw new AppError("invalid_input", "Debes aceptar el aviso para usar la IA con tus libros.");
  if (input.ageConfirmed !== true) throw new AppError("invalid_input", "FreeAI no está pensado para menores de 13 años: confirma tu edad para continuar.");
  await ctx.db.query("update accounts set ai_consent_at = now(), ai_consent_version = $2, ai_consent_age_confirmed = true where id = $1", [
    accountId,
    getConfig().AI_CONSENT_VERSION,
  ]);
  await recordMetric("ai.consent", 1, { state: "given" });
  return getAiConsent(ctx, accountId);
}

/** Retirar: desde ese momento no se envía nada más; las traducciones en cola de libros propios no se procesan. */
export async function revokeAiConsent(ctx: Ctx, accountId: string): Promise<ConsentDto> {
  await ctx.db.query("update accounts set ai_consent_at = null, ai_consent_version = null where id = $1", [accountId]);
  await recordMetric("ai.consent", 1, { state: "revoked" });
  return getAiConsent(ctx, accountId);
}
