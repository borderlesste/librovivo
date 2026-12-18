"use client";
/**
 * Voz según la plataforma:
 * - App de Android (Capacitor): reconocimiento de voz y TextToSpeech nativos (el WebView no trae Web Speech).
 * - Navegador: Web Speech API para leer; para preguntar por voz, grabación + transcripción del servidor
 *   solo si está disponible. Si no hay nada, la función se oculta y se puede escribir.
 * Los plugins se cargan bajo demanda para no pesar en la web.
 */
import { nativeSpeechEngine, webSpeechEngine, type SpeechEngine, type SpeechRecognitionLike } from "@libro-vivo/core/client";
import { isAndroidApp } from "./admob";

type Cap = { isPluginAvailable?: (name: string) => boolean };

/** El plugin existe en el APK instalado (un APK antiguo puede cargar la web nueva sin él). */
export function nativePlugin(name: "SpeechRecognition" | "TextToSpeech"): boolean {
  if (!isAndroidApp()) return false;
  const cap = (window as unknown as { Capacitor?: Cap }).Capacitor;
  return !!cap?.isPluginAvailable?.(name);
}

export function nativeDictationAvailable(): boolean {
  return nativePlugin("SpeechRecognition");
}

// El plugin va dentro de un objeto: un plugin de Capacitor devuelto tal cual desde una función async
// se trata como «thenable» (se llama a SpeechRecognition.then(), que no existe en Android) y la promesa
// no se resuelve nunca: el micrófono se quedaba en rojo sin poder pararlo.
export async function loadSpeechRecognition(): Promise<{ plugin: SpeechRecognitionLike }> {
  const { SpeechRecognition } = await import("@capacitor-community/speech-recognition");
  return { plugin: SpeechRecognition as unknown as SpeechRecognitionLike };
}

/** El navegador puede grabar audio (para la transcripción en el servidor). */
export function canRecordInBrowser(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

let engine: Promise<SpeechEngine | null> | null = null;

/** Motor de lectura en voz alta del dispositivo, o null si no hay ninguno. */
export function speechEngine(): Promise<SpeechEngine | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (!engine) {
    engine = (async () => {
      if (nativePlugin("TextToSpeech")) {
        const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
        return nativeSpeechEngine(TextToSpeech);
      }
      if ("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined") {
        return webSpeechEngine(window.speechSynthesis as never, SpeechSynthesisUtterance);
      }
      return null;
    })().catch(() => null);
  }
  return engine;
}
