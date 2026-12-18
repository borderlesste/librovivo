export interface AiPassage {
  id: string;
  anchor: string;
  chapterIdx: number;
  text: string;
}

export interface AiContext {
  /** Solo presente para los EPUB ficticios de demostración. */
  sampleKey?: string;
  bookLang?: string;
}

export type BookKind = "fiction" | "manual" | "essay" | "general";

export interface AnswerRequest {
  ctx: AiContext;
  question: string;
  /** Idioma en que se debe responder (el de la pregunta). */
  lang: string;
  mode: "question" | "explain";
  /** Pasajes autorizados (filtrados antes de generar). */
  passages: AiPassage[];
  /** Historial habilitado para este alcance (sin mensajes generados con spoilers si el filtro está activo). */
  history: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface AnswerResult {
  answer: string;
  citationIds: string[];
  abstained: boolean;
  model: string;
  simulated: boolean;
}

export interface ActivityQuestion {
  id: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  passageId: string;
}

export interface ActivityRequest {
  ctx: AiContext;
  kind: BookKind;
  lang: string;
  chapterIdx: number;
  passages: AiPassage[];
  maxQuestions: number;
}

export interface ActivityResult {
  questions: ActivityQuestion[];
  model: string;
  simulated: boolean;
}

export interface TranslateRequest {
  ctx: AiContext;
  sourceLang: string;
  targetLang: string;
  items: Array<{ id: string; anchor: string; text: string }>;
  glossary: Array<{ source: string; target: string }>;
}

export interface TranslateResult {
  items: Array<{ id: string; text: string }>;
  model: string;
  simulated: boolean;
}

export interface TextAI {
  readonly name: string;
  /** true = doble que solo funciona con material ficticio. */
  readonly simulated: boolean;
  answer(req: AnswerRequest): Promise<AnswerResult>;
  activity(req: ActivityRequest): Promise<ActivityResult>;
  translate(req: TranslateRequest): Promise<TranslateResult>;
}

export const ABSTAIN_TEXT: Record<string, string> = {
  es: "No encuentro respaldo en lo que llevas leído.",
  en: "I can't find support for that in what you've read so far.",
  "pt-BR": "Não encontro respaldo no que você leu até agora.",
  fr: "Je ne trouve rien qui le confirme dans ce que vous avez lu jusqu’ici.",
};

export function abstainText(lang: string): string {
  return ABSTAIN_TEXT[lang] ?? ABSTAIN_TEXT.es!;
}
