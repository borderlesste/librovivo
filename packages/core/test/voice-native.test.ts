import { describe, expect, it, vi } from "vitest";
import {
  bestTranscript,
  DICTATION_MAX_CHARS,
  nativeSpeechEngine,
  nativeVoiceLang,
  recognitionLang,
  startDictation,
  voiceInputMode,
  webSpeechEngine,
  type SpeechRecognitionLike,
} from "../src/reading/voice-native";

/** Doble del plugin @capacitor-community/speech-recognition con el comportamiento observado en Android. */
function fakeRecognizer(opts: { available?: boolean; perm?: string; permAfterRequest?: string; startError?: string } = {}) {
  const handlers: Record<string, (d: any) => void> = {};
  const removed: string[] = [];
  const calls = { start: [] as any[], stop: 0, requestPermissions: 0 };
  const plugin: SpeechRecognitionLike = {
    available: async () => ({ available: opts.available ?? true }),
    checkPermissions: async () => ({ speechRecognition: opts.perm ?? "granted" }),
    requestPermissions: async () => {
      calls.requestPermissions++;
      return { speechRecognition: opts.permAfterRequest ?? "granted" };
    },
    start: async (o) => {
      calls.start.push(o);
      if (opts.startError) throw new Error(opts.startError);
      handlers.listeningState?.({ status: "started" });
      return undefined;
    },
    stop: vi.fn(async () => {
      calls.stop++;
      handlers.listeningState?.({ status: "stopped" });
    }) as any,
    addListener: (async (event: string, fn: (d: any) => void) => {
      handlers[event] = fn;
      return { remove: async () => void removed.push(event) };
    }) as any,
  };
  return { plugin, calls, removed, emit: (event: string, d: any) => handlers[event]?.(d) };
}

/** Temporizador manual. */
function manualTimers() {
  const pending: Array<{ fn: () => void; ms: number; id: number }> = [];
  let n = 0;
  return {
    setTimer: (fn: () => void, ms: number) => {
      const id = ++n;
      pending.push({ fn, ms, id });
      return id;
    },
    clearTimer: (id: unknown) => {
      const i = pending.findIndex((p) => p.id === id);
      if (i >= 0) pending.splice(i, 1);
    },
    runAll() {
      while (pending.length) pending.shift()!.fn();
    },
    pending,
  };
}

function handlers() {
  return { onPartial: vi.fn(), onResult: vi.fn(), onError: vi.fn(), onEnd: vi.fn() };
}

describe("voz: utilidades", () => {
  it("elige cómo preguntar por voz según la plataforma", () => {
    expect(voiceInputMode({ nativeAvailable: true, serverTranscription: false, canRecord: false })).toBe("native");
    expect(voiceInputMode({ nativeAvailable: true, serverTranscription: true, canRecord: true })).toBe("native");
    expect(voiceInputMode({ nativeAvailable: false, serverTranscription: true, canRecord: true })).toBe("server");
    expect(voiceInputMode({ nativeAvailable: false, serverTranscription: true, canRecord: false })).toBe("none");
    expect(voiceInputMode({ nativeAvailable: false, serverTranscription: false, canRecord: true })).toBe("none");
  });

  it("convierte el idioma en una etiqueta para el reconocedor", () => {
    expect(recognitionLang("es")).toBe("es-ES");
    expect(recognitionLang("pt-BR")).toBe("pt-BR");
    expect(recognitionLang("pt")).toBe("pt-BR");
    expect(recognitionLang("en")).toBe("en-US");
    expect(recognitionLang("fr")).toBe("fr-FR");
    expect(recognitionLang("es_mx")).toBe("es-MX");
    expect(recognitionLang("")).toBe("es-ES");
    expect(recognitionLang(undefined)).toBe("es-ES");
    expect(recognitionLang("de")).toBe("de");
  });

  it("toma la primera transcripción con texto y la recorta al límite de una pregunta", () => {
    expect(bestTranscript(["", "  ¿Quién es   Mara?  ", "otra"])).toBe("¿Quién es Mara?");
    expect(bestTranscript([])).toBe("");
    expect(bestTranscript(undefined)).toBe("");
    expect(bestTranscript([null, 3])).toBe("");
    expect(bestTranscript(["a".repeat(800)])).toHaveLength(DICTATION_MAX_CHARS);
  });
});

describe("voz: dictado nativo de Android", () => {
  it("escucha, muestra el texto provisional y entrega el final para revisarlo", async () => {
    const r = fakeRecognizer();
    const tm = manualTimers();
    const h = handlers();
    const s = await startDictation(r.plugin, { lang: "es", setTimer: tm.setTimer, clearTimer: tm.clearTimer }, h);
    expect(s).not.toBeNull();
    expect(r.calls.start[0]).toEqual({ language: "es-ES", maxResults: 1, partialResults: true, popup: false });
    r.emit("partialResults", { matches: ["¿Por qué"] });
    r.emit("partialResults", { matches: ["¿Por qué subió Mara al faro?"] });
    expect(h.onPartial).toHaveBeenLastCalledWith("¿Por qué subió Mara al faro?");
    // El sistema detecta el silencio y se detiene solo.
    r.emit("listeningState", { status: "stopped" });
    expect(h.onResult).toHaveBeenCalledWith("¿Por qué subió Mara al faro?");
    expect(h.onError).not.toHaveBeenCalled();
    expect(h.onEnd).toHaveBeenCalledTimes(1);
    expect(r.removed.sort()).toEqual(["listeningState", "partialResults"]);
    expect(tm.pending).toHaveLength(0);
  });

  it("detiene la escucha a los 30 segundos", async () => {
    const r = fakeRecognizer();
    const tm = manualTimers();
    const h = handlers();
    await startDictation(r.plugin, { lang: "es", setTimer: tm.setTimer, clearTimer: tm.clearTimer }, h);
    expect(tm.pending[0]!.ms).toBe(30_000);
    r.emit("partialResults", { matches: ["hola"] });
    tm.runAll();
    expect(r.calls.stop).toBe(1);
    expect(h.onResult).toHaveBeenCalledWith("hola");
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });

  it("cierra aunque el sistema no avise del final", async () => {
    const r = fakeRecognizer();
    r.plugin.stop = async () => undefined; // en Android stop() no responde ni siempre avisa
    const tm = manualTimers();
    const h = handlers();
    const s = await startDictation(r.plugin, { lang: "es", setTimer: tm.setTimer, clearTimer: tm.clearTimer }, h);
    r.emit("partialResults", { matches: ["texto"] });
    s!.stop();
    expect(h.onEnd).not.toHaveBeenCalled();
    tm.runAll();
    expect(h.onResult).toHaveBeenCalledWith("texto");
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });

  it("sin voz reconocida avisa para escribir", async () => {
    const r = fakeRecognizer();
    const h = handlers();
    await startDictation(r.plugin, { lang: "es" }, h);
    r.emit("listeningState", { status: "stopped" });
    expect(h.onError).toHaveBeenCalledWith("no_speech");
    expect(h.onResult).not.toHaveBeenCalled();
  });

  it("cancelar descarta el texto", async () => {
    const r = fakeRecognizer();
    const h = handlers();
    const s = await startDictation(r.plugin, { lang: "es" }, h);
    r.emit("partialResults", { matches: ["algo"] });
    s!.cancel();
    expect(h.onResult).not.toHaveBeenCalled();
    expect(h.onError).not.toHaveBeenCalled();
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });

  it("pide el permiso del micrófono solo al empezar y respeta el rechazo", async () => {
    const r = fakeRecognizer({ perm: "prompt", permAfterRequest: "denied" });
    const h = handlers();
    expect(await startDictation(r.plugin, { lang: "es" }, h)).toBeNull();
    expect(r.calls.requestPermissions).toBe(1);
    expect(r.calls.start).toHaveLength(0);
    expect(h.onError).toHaveBeenCalledWith("denied");
    expect(h.onEnd).toHaveBeenCalledTimes(1);

    const ok = fakeRecognizer({ perm: "prompt", permAfterRequest: "granted" });
    expect(await startDictation(ok.plugin, { lang: "es" }, handlers())).not.toBeNull();
  });

  it("sin servicio de reconocimiento no empieza", async () => {
    const r = fakeRecognizer({ available: false });
    const h = handlers();
    expect(await startDictation(r.plugin, { lang: "es" }, h)).toBeNull();
    expect(h.onError).toHaveBeenCalledWith("unavailable");
  });

  it("traduce los errores al empezar", async () => {
    for (const [msg, code] of [
      ["Missing permission", "denied"],
      ["Speech recognition service is not available.", "unavailable"],
      ["boom", "error"],
    ] as const) {
      const r = fakeRecognizer({ startError: msg });
      const h = handlers();
      expect(await startDictation(r.plugin, { lang: "es" }, h)).toBeNull();
      expect(h.onError).toHaveBeenCalledWith(code);
      expect(h.onEnd).toHaveBeenCalledTimes(1);
      expect(r.removed.sort()).toEqual(["listeningState", "partialResults"]);
    }
  });
});

describe("voz: síntesis", () => {
  it("TextToSpeech nativo usa la voz elegida por su posición y reemplaza lo que sonaba", async () => {
    const speak = vi.fn(async () => undefined);
    const stop = vi.fn(async () => undefined);
    const tts = {
      speak,
      stop,
      getSupportedVoices: async () => ({
        voices: [
          { name: "English United States", lang: "en-US", localService: true, voiceURI: "en-us-x-sfg-local" },
          { name: "español España", lang: "es-ES", localService: true, voiceURI: "es-es-x-eea-local" },
          { name: "español España", lang: "es-ES", localService: false, voiceURI: "es-es-x-eed-network" },
        ],
      }),
    };
    const e = nativeSpeechEngine(tts);
    expect(e.kind).toBe("native");
    expect((await e.voices()).map((v) => v.voiceURI)).toEqual(["en-us-x-sfg-local", "es-es-x-eea-local", "es-es-x-eed-network"]);
    await e.speak("Hola", { lang: "es-ES", rate: 1.2, voiceURI: "es-es-x-eed-network" });
    expect(speak).toHaveBeenLastCalledWith({ text: "Hola", lang: "es-ES", rate: 1.2, voice: 2, queueStrategy: 0 });
    await e.speak("Hola", { lang: "es" });
    expect(speak).toHaveBeenLastCalledWith({ text: "Hola", lang: "es", rate: 1, queueStrategy: 0 });
    await e.speak("Hola", { lang: "es", voiceURI: "ya-no-existe" });
    expect(speak).toHaveBeenLastCalledWith({ text: "Hola", lang: "es", rate: 1, queueStrategy: 0 });
    await e.cancel();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("Samsung TTS: idioma ISO 639-2 en lang se traduce y un idioma sin voz da NoVoiceError", async () => {
    const e = nativeSpeechEngine({
      speak: async (o) => {
        if (o.lang === "pt-BR") throw new Error("This language is not supported.");
      },
      stop: async () => undefined,
      getSupportedVoices: async () => ({
        voices: [
          { name: "inglês USA", lang: "eng-x-lvariant-f00", localService: true, voiceURI: "en-US-SMTf00" },
          { name: "espanhol MEX", lang: "spa-default", localService: true, voiceURI: "es-MX-default" },
          { name: "sin etiqueta", lang: "por-default", localService: true, voiceURI: "raro" },
        ],
      }),
    });
    expect((await e.voices()).map((v) => v.lang)).toEqual(["en-US", "es-MX", "pt"]);
    await expect(e.speak("Olá", { lang: "pt-BR" })).rejects.toMatchObject({ name: "NoVoiceError" });
    await expect(e.speak("Hola", { lang: "es-MX" })).resolves.toBeUndefined();
  });

  it("nativeVoiceLang: Google TTS y etiquetas con guion bajo", () => {
    expect(nativeVoiceLang({ lang: "en-US", voiceURI: "en-us-x-sfg-local" })).toBe("en-US");
    expect(nativeVoiceLang({ lang: "pt_BR", voiceURI: "" })).toBe("pt-BR");
    expect(nativeVoiceLang({ lang: "fra-FRA", voiceURI: "x" })).toBe("fr");
  });

  it("sin voces instaladas el TextToSpeech nativo sigue funcionando", async () => {
    const e = nativeSpeechEngine({
      speak: async () => undefined,
      stop: async () => {
        throw new Error("no tts");
      },
      getSupportedVoices: async () => {
        throw new Error("no tts");
      },
    });
    expect(await e.voices()).toEqual([]);
    await expect(e.cancel()).resolves.toBeUndefined();
  });

  it("Web Speech termina al acabar, ignora la cancelación y propaga los errores reales", async () => {
    const spoken: any[] = [];
    const voices = [{ name: "Paulina", lang: "es-MX", localService: true, voiceURI: "paulina", default: false }];
    const synth = { getVoices: () => voices, speak: (u: any) => spoken.push(u), cancel: vi.fn() };
    class U {
      lang = "";
      rate = 1;
      voice: unknown;
      onend?: () => void;
      onerror?: (e: { error?: string }) => void;
      constructor(public text: string) {}
    }
    const e = webSpeechEngine(synth, U);
    const p1 = e.speak("uno", { lang: "es", voiceURI: "paulina", rate: 1.5 });
    expect(spoken[0]).toMatchObject({ text: "uno", lang: "es-MX", rate: 1.5, voice: voices[0] });
    spoken[0].onend();
    await expect(p1).resolves.toBeUndefined();

    const p2 = e.speak("dos", { lang: "pt-BR" });
    expect(spoken[1]).toMatchObject({ lang: "pt-BR" });
    spoken[1].onerror({ error: "interrupted" });
    await expect(p2).resolves.toBeUndefined();

    const p3 = e.speak("tres", { lang: "es" });
    spoken[2].onerror({ error: "synthesis-failed" });
    await expect(p3).rejects.toThrow("synthesis-failed");

    await e.cancel();
    expect(synth.cancel).toHaveBeenCalled();
  });
});
