/**
 * Voz en el dispositivo, sin dependencias de navegador ni de Capacitor: utilidades puras y adaptadores que
 * reciben el plugin (o speechSynthesis) inyectado, para poder probarlos sin un teléfono.
 *
 * - Dictado: reconocimiento de voz nativo de Android (SpeechRecognizer). Libro Vivo no graba ni guarda audio;
 *   el servicio de reconocimiento del teléfono (normalmente Google) puede procesarlo en sus servidores.
 * - Lectura: síntesis de voz del dispositivo (TextToSpeech nativo en Android, Web Speech API en el navegador).
 *   Es una voz genérica: nunca se imita la voz del autor (spec v1.3, sección 3).
 */
import type { VoiceLike } from "./speech";

/** Máximo por pregunta hablada (spec v1.3). */
export const DICTATION_MAX_SECONDS = 30;
/** Mismo límite que una pregunta escrita. */
export const DICTATION_MAX_CHARS = 500;

export type VoiceInputMode = "native" | "server" | "none";

/**
 * Cómo se puede preguntar por voz:
 * - native: app de Android con reconocimiento del sistema (gratis, sin subir audio a Libro Vivo).
 * - server: navegador que graba y el servidor transcribe (solo si hay un transcriptor configurado).
 * - none: no hay voz; se ofrece escribir.
 */
export function voiceInputMode(opts: { nativeAvailable: boolean; serverTranscription: boolean; canRecord: boolean }): VoiceInputMode {
  if (opts.nativeAvailable) return "native";
  if (opts.serverTranscription && opts.canRecord) return "server";
  return "none";
}

const RECOGNITION_LOCALES: Record<string, string> = { es: "es-ES", en: "en-US", fr: "fr-FR", pt: "pt-BR" };

/** Etiqueta BCP 47 para el reconocedor: «es» → «es-ES», «pt-BR» se respeta. */
export function recognitionLang(lang: string | null | undefined): string {
  const clean = String(lang ?? "").trim().replace("_", "-");
  if (!clean) return "es-ES";
  if (clean.includes("-")) {
    const [base, region] = clean.split("-");
    return `${base!.toLowerCase()}-${region!.toUpperCase()}`;
  }
  return RECOGNITION_LOCALES[clean.toLowerCase()] ?? clean.toLowerCase();
}

/** Primera transcripción con texto, sin espacios sobrantes y recortada al límite de una pregunta. */
export function bestTranscript(matches: readonly unknown[] | null | undefined): string {
  for (const m of matches ?? []) {
    const s = typeof m === "string" ? m.replace(/\s+/g, " ").trim() : "";
    if (s) return s.slice(0, DICTATION_MAX_CHARS);
  }
  return "";
}

// ── Dictado nativo ─────────────────────────────────────────────────────────

type Listener = { remove: () => Promise<void> | void };

/** Lo que se usa de @capacitor-community/speech-recognition. */
export interface SpeechRecognitionLike {
  available(): Promise<{ available: boolean }>;
  checkPermissions(): Promise<{ speechRecognition: string }>;
  requestPermissions(): Promise<{ speechRecognition: string }>;
  start(o: { language?: string; maxResults?: number; partialResults?: boolean; popup?: boolean }): Promise<unknown>;
  stop(): Promise<void>;
  addListener(event: "partialResults", fn: (d: { matches: string[] }) => void): Promise<Listener>;
  addListener(event: "listeningState", fn: (d: { status: "started" | "stopped" }) => void): Promise<Listener>;
}

export type DictationError = "unavailable" | "denied" | "no_speech" | "error";

export interface DictationHandlers {
  /** Texto provisional mientras la persona habla. */
  onPartial?: (text: string) => void;
  /** Fin con texto: la persona lo revisa antes de enviarlo. */
  onResult: (text: string) => void;
  onError: (code: DictationError) => void;
  /** Siempre se llama una vez al terminar (con o sin texto). */
  onEnd?: () => void;
}

export interface DictationOptions {
  lang: string;
  maxSeconds?: number;
  /** Temporizador inyectable (pruebas). */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
}

export interface DictationSession {
  /** Termina de escuchar y entrega lo reconocido hasta ahora. */
  stop(): void;
  /** Descarta: no entrega texto. */
  cancel(): void;
}

/**
 * Inicia el dictado: comprueba el servicio, pide el permiso del micrófono solo ahora (al pulsar), escucha
 * hasta que la persona calla, pulsa detener o se cumplen 30 s. Nunca arranca solo.
 */
export async function startDictation(plugin: SpeechRecognitionLike, opts: DictationOptions, h: DictationHandlers): Promise<DictationSession | null> {
  const setT = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearT = opts.clearTimer ?? ((t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>));
  const maxMs = (opts.maxSeconds ?? DICTATION_MAX_SECONDS) * 1000;

  const fail = (code: DictationError) => {
    h.onError(code);
    h.onEnd?.();
    return null;
  };

  try {
    if (!(await plugin.available()).available) return fail("unavailable");
  } catch {
    return fail("unavailable");
  }
  try {
    let perm = (await plugin.checkPermissions()).speechRecognition;
    if (perm !== "granted") perm = (await plugin.requestPermissions()).speechRecognition;
    if (perm !== "granted") return fail("denied");
  } catch {
    return fail("denied");
  }

  let latest = "";
  let done = false;
  let cancelled = false;
  let heardStart = false;
  const listeners: Listener[] = [];
  const timers: unknown[] = [];

  const finish = () => {
    if (done) return;
    done = true;
    timers.forEach((t) => clearT(t));
    listeners.forEach((l) => void Promise.resolve(l.remove()).catch(() => undefined));
    if (!cancelled) {
      if (latest) h.onResult(latest);
      else h.onError("no_speech");
    }
    h.onEnd?.();
  };
  // stop() del plugin no responde en Android: no se espera.
  const stopPlugin = () => void plugin.stop().catch(() => undefined);

  listeners.push(
    await plugin.addListener("partialResults", (d) => {
      if (done) return;
      const s = bestTranscript(d?.matches);
      if (s) {
        latest = s;
        h.onPartial?.(s);
      }
    }),
  );
  listeners.push(
    await plugin.addListener("listeningState", (d) => {
      if (d?.status === "started") heardStart = true;
      // El reconocedor se detiene solo tras un silencio, por error o al pedirlo.
      if (d?.status === "stopped" && heardStart) finish();
    }),
  );

  try {
    await plugin.start({ language: recognitionLang(opts.lang), maxResults: 1, partialResults: true, popup: false });
    heardStart = true;
  } catch (err: any) {
    const msg = String(err?.message ?? err ?? "");
    done = true;
    listeners.forEach((l) => void Promise.resolve(l.remove()).catch(() => undefined));
    return fail(/permission/i.test(msg) ? "denied" : /not available|unavailable|unimplemented/i.test(msg) ? "unavailable" : "error");
  }

  // Tope de 30 s; si el sistema no avisa del final, se cierra igualmente poco después.
  timers.push(
    setT(() => {
      stopPlugin();
      timers.push(setT(finish, 1500));
    }, maxMs),
  );

  return {
    stop() {
      if (done) return;
      stopPlugin();
      timers.push(setT(finish, 1500));
    },
    cancel() {
      if (done) return;
      cancelled = true;
      stopPlugin();
      finish();
    },
  };
}

// ── Síntesis de voz ────────────────────────────────────────────────────────

export interface EngineVoice extends VoiceLike {
  voiceURI: string;
}

/** Motor de voz común para el lector y la conversación. speak() termina cuando acaba de hablar. */
export interface SpeechEngine {
  readonly kind: "native" | "web";
  voices(): Promise<EngineVoice[]>;
  speak(text: string, o: { lang: string; rate?: number; voiceURI?: string | null }): Promise<void>;
  cancel(): Promise<void>;
  /** Avisa si cambia la lista de voces (solo en el navegador). */
  onVoicesChanged?(fn: () => void): () => void;
}

/** Lo que se usa de @capacitor-community/text-to-speech. */
export interface TextToSpeechLike {
  speak(o: { text: string; lang?: string; rate?: number; voice?: number; queueStrategy?: number }): Promise<void>;
  stop(): Promise<void>;
  getSupportedVoices(): Promise<{ voices: Array<{ name: string; lang: string; localService: boolean; voiceURI: string; default?: boolean }> }>;
}

const ISO3_TO_ISO1: Record<string, string> = {
  eng: "en", spa: "es", por: "pt", fra: "fr", fre: "fr", deu: "de", ger: "de", ita: "it", nld: "nl", dut: "nl",
  rus: "ru", jpn: "ja", kor: "ko", zho: "zh", chi: "zh", ara: "ar", hin: "hi", tur: "tr", pol: "pl", cat: "ca",
};

/**
 * Idioma BCP 47 de una voz nativa. Algunos motores (Samsung TTS) dan «eng-x-lvariant-f00» o «spa-default»
 * en lang y la etiqueta buena en voiceURI («en-US-SMTf00»): se prefiere voiceURI y se traduce el código ISO 639-2.
 */
export function nativeVoiceLang(v: { lang?: string; voiceURI?: string }): string {
  const fromUri = /^([a-z]{2})[-_]([A-Za-z]{2})(?=$|[-_])/.exec(String(v.voiceURI ?? ""));
  if (fromUri) return `${fromUri[1]}-${fromUri[2]!.toUpperCase()}`;
  const raw = String(v.lang ?? "").replace(/_/g, "-");
  const [base = "", region] = raw.split("-");
  const iso1 = ISO3_TO_ISO1[base.toLowerCase()] ?? base.toLowerCase();
  return region && /^[A-Za-z]{2}$/.test(region) ? `${iso1}-${region.toUpperCase()}` : iso1;
}

/** El motor nativo rechazó el idioma: no hay voz instalada para él. */
export class NoVoiceError extends Error {
  constructor(lang: string) {
    super(`no_voice:${lang}`);
    this.name = "NoVoiceError";
  }
}

/** TextToSpeech nativo de Android. La voz se elige por su posición en getSupportedVoices (orden estable). */
export function nativeSpeechEngine(tts: TextToSpeechLike): SpeechEngine {
  let cache: EngineVoice[] | null = null;
  const load = async (): Promise<EngineVoice[]> => {
    if (!cache) {
      try {
        const { voices } = await tts.getSupportedVoices();
        cache = (voices ?? []).map((v) => ({ name: v.name, lang: nativeVoiceLang(v), localService: !!v.localService, voiceURI: v.voiceURI, default: !!v.default }));
      } catch {
        cache = [];
      }
    }
    return cache;
  };
  return {
    kind: "native",
    voices: load,
    async speak(text, o) {
      const list = await load();
      const idx = o.voiceURI ? list.findIndex((v) => v.voiceURI === o.voiceURI) : -1;
      try {
        await tts.speak({
          text,
          lang: o.lang,
          rate: o.rate ?? 1,
          ...(idx >= 0 ? { voice: idx } : {}),
          queueStrategy: 0, // Flush: reemplaza lo que estuviera sonando
        });
      } catch (err: any) {
        if (/language is not supported|not supported/i.test(String(err?.message ?? err ?? ""))) throw new NoVoiceError(o.lang);
        throw err;
      }
    },
    async cancel() {
      await tts.stop().catch(() => undefined);
    },
  };
}

/** Lo que se usa de window.speechSynthesis. */
export interface SynthLike {
  getVoices(): Array<{ name: string; lang: string; localService: boolean; voiceURI: string; default: boolean }>;
  speak(u: any): void;
  cancel(): void;
  resume?(): void;
  paused?: boolean;
  addEventListener?(type: "voiceschanged", fn: () => void): void;
  removeEventListener?(type: "voiceschanged", fn: () => void): void;
}

/** Web Speech API del navegador. Un error «interrupted»/«canceled» (por cancel()) termina sin error. */
export function webSpeechEngine(synth: SynthLike, Utterance: new (text: string) => any): SpeechEngine {
  return {
    kind: "web",
    async voices() {
      return synth.getVoices().map((v) => ({ name: v.name, lang: v.lang, localService: v.localService, voiceURI: v.voiceURI, default: v.default }));
    },
    speak(text, o) {
      return new Promise<void>((resolve, reject) => {
        const u = new Utterance(text);
        const voice = o.voiceURI ? synth.getVoices().find((v) => v.voiceURI === o.voiceURI) : undefined;
        u.lang = voice?.lang ?? o.lang;
        if (voice) u.voice = voice;
        u.rate = o.rate ?? 1;
        u.onend = () => resolve();
        u.onerror = (e: { error?: string }) => (e?.error === "interrupted" || e?.error === "canceled" ? resolve() : reject(new Error(e?.error || "error")));
        if (synth.paused) synth.resume?.();
        synth.speak(u);
      });
    },
    async cancel() {
      synth.cancel();
    },
    onVoicesChanged(fn) {
      synth.addEventListener?.("voiceschanged", fn);
      return () => synth.removeEventListener?.("voiceschanged", fn);
    },
  };
}
