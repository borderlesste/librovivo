/** Errores de dominio con código estable para la API y mensaje seguro para el usuario. */
export type ErrorCode =
  | "unauthorized"
  | "not_found"
  | "forbidden"
  | "invalid_input"
  | "conflict"
  | "quota_exceeded"
  | "active_books_limit"
  | "rate_limited"
  | "file_too_large"
  | "invalid_epub"
  | "invalid_pdf"
  | "pdf_no_text"
  | "pdf_protected"
  | "too_many_pages"
  | "drm_protected"
  | "no_text"
  | "too_many_files"
  | "too_much_text"
  | "ai_unavailable"
  | "ai_consent_required"
  | "ai_invalid_output"
  | "ai_provider_error"
  | "pair_unsupported"
  | "transcription_unavailable"
  | "storage_error"
  | "not_ready";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status: number = statusFor(code),
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

function statusFor(code: ErrorCode): number {
  switch (code) {
    case "unauthorized":
      return 401;
    case "forbidden":
    case "ai_consent_required":
      return 403;
    case "not_found":
      return 404;
    case "conflict":
    case "not_ready":
      return 409;
    case "file_too_large":
      return 413;
    case "quota_exceeded":
    case "active_books_limit":
    case "rate_limited":
      return 429;
    case "ai_unavailable":
    case "transcription_unavailable":
      return 503;
    case "ai_provider_error":
    case "ai_invalid_output":
    case "storage_error":
      return 502;
    default:
      return 400;
  }
}

export const notFound = (what = "Recurso") => new AppError("not_found", `${what} no encontrado`);
