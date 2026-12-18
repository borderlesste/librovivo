"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { pickVoice, splitForSpeech, type EngineVoice, type SpeechEngine } from "@libro-vivo/core/client";
import { speechEngine } from "@/lib/voice";

/**
 * Lectura del capítulo en voz alta con la voz del dispositivo: TextToSpeech nativo en la app de Android
 * y Web Speech API en el navegador. FreeAI no ofrece voz; el texto no sale del dispositivo salvo que el
 * usuario elija una voz «en línea».
 * Pausar cancela y reanudar repite el fragmento actual: la pausa nativa falla en Chrome para Android.
 */
export type ListenItem = { pid: string; text: string; lang: string };
export type ListenStatus = "idle" | "playing" | "paused";

export const LISTEN_RATES = [0.8, 1, 1.2, 1.5] as const;

function stored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* sin almacenamiento: la preferencia vale solo en esta visita */
  }
}

export function useReadAloud(opts: { onPassage: (index: number) => void; onEnd: () => void }) {
  const [supported, setSupported] = useState(false);
  const [status, setStatus] = useState<ListenStatus>("idle");
  const [currentPid, setCurrentPid] = useState<string | null>(null);
  const [voices, setVoices] = useState<EngineVoice[]>([]);
  const [rate, setRateState] = useState(1);
  const [voiceURI, setVoiceURIState] = useState<string | null>(null);
  const [error, setError] = useState<"no_voice" | "error" | null>(null);
  const st = useRef({ items: [] as ListenItem[], chunks: [] as string[][], pi: 0, ci: 0, token: 0, rate: 1, voiceURI: null as string | null });
  const cb = useRef(opts);
  cb.current = opts;
  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const eng = useRef<SpeechEngine | null>(null);
  const voiceList = useRef<EngineVoice[]>([]);

  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void speechEngine().then((e) => {
      if (!alive || !e) return;
      eng.current = e;
      setSupported(true);
      const r = Number(stored("lv-tts-rate"));
      if ((LISTEN_RATES as readonly number[]).includes(r)) {
        setRateState(r);
        st.current.rate = r;
      }
      const v = stored("lv-tts-voice");
      if (v) {
        setVoiceURIState(v);
        st.current.voiceURI = v;
      }
      const load = () =>
        void e.voices().then((list) => {
          if (!alive) return;
          voiceList.current = list;
          setVoices(list);
        });
      load();
      off = e.onVoicesChanged?.(load);
    });
    return () => {
      alive = false;
      off?.();
    };
  }, []);

  const keepAwake = useCallback(async (on: boolean) => {
    try {
      if (on && !wake.current && "wakeLock" in navigator) wake.current = await (navigator as any).wakeLock.request("screen");
      if (!on && wake.current) {
        await wake.current.release();
        wake.current = null;
      }
    } catch {
      wake.current = null; // sin Wake Lock: la pantalla puede apagarse y detener la lectura
    }
  }, []);

  const halt = useCallback(() => {
    st.current.token++;
    if (timer.current) clearTimeout(timer.current);
    void eng.current?.cancel();
  }, []);

  const finish = useCallback(() => {
    halt();
    setStatus("idle");
    setCurrentPid(null);
    void keepAwake(false);
    cb.current.onEnd();
  }, [halt, keepAwake]);

  const speakCurrent = useCallback((): void => {
    const s = st.current;
    const my = ++s.token;
    const item = s.items[s.pi];
    if (!item) return finish();
    const chunk = s.chunks[s.pi]?.[s.ci];
    const advance = (): void => {
      if (my !== s.token) return;
      s.ci++;
      if (s.ci < (s.chunks[s.pi]?.length ?? 0)) return speakCurrent();
      s.pi++;
      s.ci = 0;
      if (s.pi >= s.items.length) return finish();
      setCurrentPid(s.items[s.pi]!.pid);
      cb.current.onPassage(s.pi);
      speakCurrent();
    };
    if (chunk === undefined) return advance();
    const e = eng.current;
    if (!e) return finish();
    const voice = pickVoice(voiceList.current, item.lang, s.voiceURI);
    e.speak(chunk, { lang: voice?.lang ?? item.lang, rate: s.rate, voiceURI: voice?.voiceURI ?? null }).then(advance, (err: unknown) => {
      if (my !== s.token) return; // cancelado a propósito (pausa, salto o cambio de voz)
      // Código, no el texto del motor (que llega en inglés): la página muestra un aviso traducido.
      setError(err instanceof Error && err.name === "NoVoiceError" ? "no_voice" : "error");
      halt();
      setStatus("idle");
      setCurrentPid(null);
      void keepAwake(false);
    });
  }, [finish, halt, keepAwake]);

  /** Repite el fragmento actual tras cancelar (cambio de voz, velocidad o salto de página). */
  const restartChunk = useCallback(() => {
    halt();
    timer.current = setTimeout(speakCurrent, 80); // Chrome ignora un speak() inmediatamente después de cancel()
  }, [halt, speakCurrent]);

  const start = useCallback(
    (items: ListenItem[], from: number) => {
      if (!supported || items.length === 0) return;
      const s = st.current;
      s.items = items;
      s.chunks = items.map((i) => splitForSpeech(i.text));
      s.pi = Math.max(0, Math.min(items.length - 1, from));
      s.ci = 0;
      setError(null);
      setStatus("playing");
      setCurrentPid(items[s.pi]!.pid);
      void keepAwake(true);
      restartChunk();
    },
    [supported, keepAwake, restartChunk],
  );

  const pause = useCallback(() => {
    halt();
    setStatus("paused");
    void keepAwake(false);
  }, [halt, keepAwake]);

  const resume = useCallback(() => {
    setStatus("playing");
    void keepAwake(true);
    restartChunk();
  }, [keepAwake, restartChunk]);

  const stop = useCallback(() => {
    halt();
    setStatus("idle");
    setCurrentPid(null);
    void keepAwake(false);
  }, [halt, keepAwake]);

  /** Salto manual de página: continúa desde el primer pasaje de la página nueva. */
  const jumpTo = useCallback(
    (index: number, playing: boolean) => {
      const s = st.current;
      if (!s.items[index]) return;
      s.pi = index;
      s.ci = 0;
      setCurrentPid(s.items[index]!.pid);
      if (playing) restartChunk();
      else halt();
    },
    [halt, restartChunk],
  );

  const setRate = useCallback(
    (r: number, playing: boolean) => {
      st.current.rate = r;
      setRateState(r);
      store("lv-tts-rate", String(r));
      if (playing) restartChunk();
    },
    [restartChunk],
  );

  const setVoice = useCallback(
    (uri: string, playing: boolean) => {
      st.current.voiceURI = uri;
      setVoiceURIState(uri);
      store("lv-tts-voice", uri);
      if (playing) restartChunk();
    },
    [restartChunk],
  );

  useEffect(
    () => () => {
      halt();
      void keepAwake(false);
    },
    [halt, keepAwake],
  );

  return { supported, status, currentPid, voices, rate, voiceURI, error, start, pause, resume, stop, jumpTo, setRate, setVoice };
}
