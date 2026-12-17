"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { AdDecision } from "@libro-vivo/core/client";
import { api } from "@/lib/api";
import { useT } from "@/i18n";

type State = "idle" | "loading" | "loaded" | "gone";

/**
 * Banner de prueba (sin red publicitaria real). Un único bloque en la Biblioteca, etiquetado «Publicidad».
 * - No se envía ningún dato de la cuenta ni del contenido: la "solicitud" es local.
 * - No reserva espacio mientras carga; si no carga, nunca aparece (sin saltos).
 * - Al aparecer, avisa al padre para bloquear toques durante un instante (evita toques accidentales).
 * Para probar estados en desarrollo: ?anuncio=demora | sin-inventario | error | lento
 */
export function AdBanner({ onShown }: { onShown?: () => void }) {
  const t = useT();
  const [decision, setDecision] = useState<AdDecision | null>(null);
  const [state, setState] = useState<State>("idle");
  const started = useRef(0);

  useEffect(() => {
    api<AdDecision>("/ads/decision")
      .then(setDecision)
      .catch(() => setState("gone"));
  }, []);

  useEffect(() => {
    if (!decision) return;
    const report = (s: string) => void api("/ads/event", { body: { state: s, ms: Date.now() - started.current } }).catch(() => undefined);
    if (!decision.request) {
      setState("gone");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setState("gone");
      report("offline");
      return;
    }
    const mode = new URLSearchParams(window.location.search).get("anuncio");
    started.current = Date.now();
    setState("loading");
    const delay = mode === "demora" ? 2500 : mode === "lento" ? 6000 : 400 + Math.random() * 500;
    const timeout = setTimeout(() => {
      setState("gone");
      report("timeout");
    }, 4000);
    const timer = setTimeout(() => {
      clearTimeout(timeout);
      if (mode === "sin-inventario") {
        setState("gone");
        report("no_fill");
      } else if (mode === "error") {
        setState("gone");
        report("error");
      } else {
        setState("loaded");
        report("loaded");
        onShown?.();
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      clearTimeout(timeout);
    };
  }, [decision, onShown]);

  if (decision && !decision.request && decision.reason === "needs_choice") {
    return (
      <p className="small muted" style={{ margin: "18px 0 0" }}>
        {t("ads.settings")}: <Link href="/ajustes#anuncios">elige tu preferencia</Link>.
      </p>
    );
  }
  if (state !== "loaded") return null;
  return (
    <aside className="ad-slot ad-enter" aria-label={t("ads.label")}>
      <div className="ad-label">{t("ads.label")}</div>
      <div className="ad-body">
        <div className="ad-art" aria-hidden="true" />
        <div>
          <strong>Anuncio de prueba</strong>
          <div className="small muted">{t("ads.demo")}</div>
        </div>
      </div>
    </aside>
  );
}
