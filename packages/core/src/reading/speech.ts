/**
 * Lectura en voz alta con la voz del dispositivo (Web Speech API): utilidades puras.
 * FreeAI no ofrece voz (sección 8); el texto del libro no sale del dispositivo salvo que el usuario
 * elija una voz «en línea» del navegador.
 */

/** Límite por fragmento: Chrome corta las locuciones largas (~15 s) y en Android tarda en empezar las muy largas. */
export const SPEECH_CHUNK_MAX = 220;

/** Divide un pasaje en fragmentos cortos por oraciones; las oraciones largas se cortan en comas o espacios. */
export function splitForSpeech(text: string, max = SPEECH_CHUNK_MAX): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+(?:[.!?…]+[»"”’)\]]*|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [clean];
  const pieces: string[] = [];
  for (const s of sentences) {
    if (s.length <= max) {
      pieces.push(s);
      continue;
    }
    let rest = s;
    while (rest.length > max) {
      const window = rest.slice(0, max);
      let cut = Math.max(window.lastIndexOf(", "), window.lastIndexOf("; "), window.lastIndexOf(": "));
      if (cut < max * 0.4) cut = window.lastIndexOf(" ");
      if (cut <= 0) cut = max - 1;
      pieces.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) pieces.push(rest);
  }
  // Une fragmentos muy cortos con el siguiente para que la voz no suene entrecortada.
  const out: string[] = [];
  for (const p of pieces) {
    const last = out.at(-1);
    if (last !== undefined && last.length + p.length + 1 <= max && last.length < 60) out[out.length - 1] = `${last} ${p}`;
    else out.push(p);
  }
  return out;
}

export interface VoiceLike {
  name: string;
  lang: string;
  localService: boolean;
  default?: boolean;
  voiceURI?: string;
}

const norm = (l: string) => l.replace("_", "-").toLowerCase();

/** Voces que sirven para un idioma (mismo idioma base); primero las del dispositivo y la variante exacta. */
export function voicesFor<V extends VoiceLike>(voices: readonly V[], lang: string): V[] {
  const want = norm(lang);
  const base = want.split("-")[0]!;
  const score = (v: V) => {
    const l = norm(v.lang);
    return (v.localService ? 0 : 10) + (l === want ? 0 : l.startsWith(`${base}-`) || l === base ? 2 : 50) + (v.default ? 0 : 1);
  };
  return voices
    .filter((v) => {
      const l = norm(v.lang);
      return l === base || l.startsWith(`${base}-`);
    })
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
}

/** Voz por defecto: la preferida si sigue disponible para ese idioma; si no, la mejor del dispositivo. */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: string, preferredURI?: string | null): V | null {
  const list = voicesFor(voices, lang);
  if (preferredURI) {
    const found = list.find((v) => (v.voiceURI ?? v.name) === preferredURI);
    if (found) return found;
  }
  return list[0] ?? null;
}
