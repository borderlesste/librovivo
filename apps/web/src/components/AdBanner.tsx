"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { AdDecision } from "@libro-vivo/core/client";
import { api } from "@/lib/api";
import { useT } from "@/i18n";
import { isAndroidApp, prepareAdmob, showNativeBanner, type NativeBannerHandle } from "@/lib/admob";

type State = "idle" | "loading" | "loaded" | "native" | "gone";

/**
 * En el cliente Android con AdMob (ADS_MODE test/live): banner nativo anclado abajo, solo mientras se ve la
 * Biblioteca, con la etiqueta «Publicidad» encima y el espacio reservado al final del contenido.
 * En la web: banner de prueba (sin red publicitaria real) con ADS_MODE mock/test; nada con live.
 *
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
  const [nativeHeight, setNativeHeight] = useState(0);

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
    // Cliente Android con AdMob: anuncio nativo (prueba o real).
    if (isAndroidApp() && decision.admob) {
      const admob = decision.admob;
      let handle: NativeBannerHandle | null = null;
      let cancelled = false;
      started.current = Date.now();
      setState("loading");
      void (async () => {
        try {
          const consent = await prepareAdmob(admob);
          if (cancelled) return;
          if (!consent.canRequestAds) {
            setState("gone");
            report("not_requested");
            return;
          }
          handle = await showNativeBanner(admob, {
            onLoaded: () => {
              if (cancelled) return;
              setState("native");
              report("loaded");
              onShown?.();
            },
            onFailed: (code) => {
              if (cancelled) return;
              setState("gone");
              report(code === 3 ? "no_fill" : "error"); // 3 = sin inventario
            },
            onSize: (h) => !cancelled && setNativeHeight(h),
          });
          if (cancelled) void handle.remove();
        } catch {
          if (!cancelled) {
            setState("gone");
            report("error");
          }
        }
      })();
      return () => {
        cancelled = true;
        void handle?.remove();
        setNativeHeight(0);
      };
    }
    // En la web solo hay banner simulado; con anuncios reales (live) no se muestra nada fuera de la app.
    if (decision.mode === "live" || isAndroidApp()) {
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

  // Mientras el banner nativo está visible, el final de la página no queda tapado.
  useEffect(() => {
    if (state !== "native") return;
    const root = document.documentElement;
    root.style.setProperty("--ad-native-space", `${(nativeHeight || 60) + 28}px`);
    return () => {
      root.style.removeProperty("--ad-native-space");
    };
  }, [state, nativeHeight]);

  if (decision && !decision.request && decision.reason === "needs_age") {
    return (
      <p className="small muted" style={{ margin: "18px 0 0" }}>
        <Link href="/ajustes#anuncios">{t("ads.needsAge")}</Link>
      </p>
    );
  }
  if (state === "native") {
    // El banner nativo flota abajo; se rotula encima («Publicidad»).
    return (
      <div className="ad-native-label" style={{ bottom: nativeHeight || 60 }} role="note">
        {t("ads.label")}
      </div>
    );
  }
  if (state !== "loaded") return null;
  return (
    <aside className="ad-slot ad-enter" aria-label={t("ads.label")}>
      <div className="ad-label">{t("ads.label")}</div>
      <div className="ad-body">
        <div className="ad-art" aria-hidden="true" />
        <div>
          <strong>{t("ads.demoTitle")}</strong>
          <div className="small muted">{t("ads.demo")}</div>
        </div>
      </div>
    </aside>
  );
}
