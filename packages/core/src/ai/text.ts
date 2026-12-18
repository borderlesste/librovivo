const STOP = new Set(
  (
    // es
    "el la los las un una unos unas de del al a en y o u que qué por para con sin se su sus lo le les me mi mis te tu tus es son era eran fue fueron ser estar estaba había habia hay tenía tenia tiene tienen como cómo cuando cuándo donde dónde quien quién quienes cual cuál cuales cuánto cuántos cuantos muy mas más pero porque ya no si sí este esta estos estas ese esa eso esos esas aquel también tambien hacer hace hizo dice dijo algo nada todo toda todos ellos ella él ellas nos qué cuál puede pueden libro capítulo capitulo " +
    // en
    "the a an of to in on at by for with from and or but not is are was were be been being have has had do does did what why who whom which when where how this that these those it its he she they them his her their i you we our your about into than then there here would could should will can may book chapter " +
    // pt
    "o os um uma uns umas do da dos das no na nos nas ao aos à às e ou que por para com sem se seu sua seus suas lhe é são era foi ser estar estava tinha tem têm como quando onde quem qual quais quanto quantos muito mais mas porque já não sim este esta isso esse essa aquele também fazer faz fez diz disse você vocês ele ela eles elas livro capítulo"
  ).split(/\s+/),
);

export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Palabras con contenido, normalizadas y recortadas a un prefijo (lematización tosca). */
export function contentTokens(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((w) => w.length > 2 && !STOP.has(w)).map((w) => fold(w).slice(0, 6)))];
}

/** Idioma probable de una pregunta corta; si no hay señales usa el idioma de la interfaz. */
export function guessQuestionLang(text: string, fallback: string): string {
  const t = ` ${text.toLowerCase()} `;
  const score = { es: 0, en: 0, "pt-BR": 0, fr: 0 } as Record<string, number>;
  if (/[¿¡ñ]/.test(t)) score.es! += 3;
  if (/[ãõ]/.test(t)) score["pt-BR"]! += 3;
  if (/[èêëàâîïôûùœ]/.test(t)) score.fr! += 3;
  for (const w of [" qué ", " por qué ", " cómo ", " quién ", " dónde ", " cuál ", " cuándo ", " el ", " los ", " las ", " del ", " es ", " una "]) if (t.includes(w)) score.es!++;
  for (const w of [" what ", " why ", " who ", " how ", " where ", " which ", " when ", " the ", " does ", " did ", " is ", " was "]) if (t.includes(w)) score.en!++;
  for (const w of [" o que ", " por que ", " quem ", " onde ", " qual ", " quando ", " você ", " não ", " os ", " das ", " dos ", " uma "]) if (t.includes(w)) score["pt-BR"]!++;
  for (const w of [" qu'est-ce ", " pourquoi ", " comment ", " qui ", " où ", " quel ", " quelle ", " quand ", " le ", " les ", " des ", " est-ce ", " une ", " dans "]) if (t.includes(w)) score.fr!++;
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0]!;
  return best[1] > 0 ? best[0] : fallback;
}

export function wordCount(text: string): number {
  return (text.match(/\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length;
}
