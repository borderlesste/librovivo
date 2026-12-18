/**
 * Utilidades puras seguras para el navegador (sin Node, sin base de datos).
 */
export * from "./library/grouping";
export * from "./reading/intervals";
export * from "./reading/speech";
export * from "./reading/voice-native";
export { LANG_NAMES, normalizeLang } from "./epub/lang";
export * from "./i18n/locale";
export type { LibraryDto, CategoryDto } from "./services/library";
export type { BookDetailDto, ChapterContentDto, PassageDto, ProgressDto, ChapterDto } from "./services/reading";
export type { ConversationDto, MessageDto, CitationDto } from "./services/chat";
export type { ActivityDto, AnswerFeedback } from "./services/activities";
export type { EstimateDto, TranslationDto } from "./services/translation";
export type { AdDecision } from "./services/ads";
export type { ConsentDto } from "./services/consent";
export type { AiReportDto, AiReportReason } from "./services/reports";
export type { QuotaSummary, QuotaItem, Resource } from "./quota/quota";
