/** Normaliza etiquetas de idioma a las que usa la app: 'es', 'en', 'pt-BR', 'fr', 'ht' u otra en minúsculas. */
export function normalizeLang(tag: string | undefined | null): string | undefined {
  if (!tag) return undefined;
  const t = tag.trim().replace("_", "-").toLowerCase();
  if (!t) return undefined;
  if (t.startsWith("pt")) return "pt-BR";
  if (t.startsWith("es")) return "es";
  if (t.startsWith("en")) return "en";
  if (t.startsWith("fr")) return "fr";
  if (t === "ht" || t.startsWith("ht-")) return "ht";
  return t.split("-")[0];
}

const STOPWORDS: Record<string, string[]> = {
  es: ["el", "la", "los", "las", "de", "que", "y", "en", "un", "una", "por", "con", "para", "se", "del", "al", "es", "su", "lo", "como", "pero", "muy"],
  en: ["the", "and", "of", "to", "a", "in", "is", "it", "that", "was", "he", "she", "for", "with", "on", "as", "his", "her", "at", "by", "you", "had"],
  "pt-BR": ["o", "a", "os", "as", "de", "que", "e", "em", "um", "uma", "para", "com", "não", "do", "da", "no", "na", "se", "ao", "você", "mais", "muito"],
};

/** Detección heurística (palabras vacías). Devuelve undefined si no hay evidencia suficiente. */
export function detectLang(text: string): string | undefined {
  const words = text.toLowerCase().match(/[\p{L}]+/gu)?.slice(0, 4000) ?? [];
  if (words.length < 20) return undefined;
  let best: string | undefined;
  let bestScore = 0;
  let second = 0;
  for (const [lang, list] of Object.entries(STOPWORDS)) {
    const set = new Set(list);
    const score = words.reduce((n, w) => n + (set.has(w) ? 1 : 0), 0) / words.length;
    if (score > bestScore) {
      second = bestScore;
      bestScore = score;
      best = lang;
    } else if (score > second) second = score;
  }
  if (bestScore < 0.08 || bestScore - second < 0.02) return undefined;
  return best;
}

export const LANG_NAMES: Record<string, string> = {
  es: "Español",
  en: "English",
  "pt-BR": "Português (Brasil)",
  fr: "Français",
  ht: "Kreyòl ayisyen",
};
