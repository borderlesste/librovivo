"use client";
/**
 * AdMob nativo dentro del cliente Android (Capacitor). En la web normal no hace nada.
 * Orden obligatorio: inicializar el SDK → consentimiento de Google (UMP) → solo entonces pedir anuncios.
 * El plugin se carga bajo demanda para no pesar en la web.
 */
import type { AdDecision } from "@libro-vivo/core/client";

type Cap = { isNativePlatform?: () => boolean; getPlatform?: () => string };

export function isAndroidApp(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { Capacitor?: Cap; androidBridge?: unknown };
  // El puente nativo de Capacitor en Android se inyecta como «androidBridge».
  return (!!w.Capacitor?.isNativePlatform?.() && w.Capacitor?.getPlatform?.() === "android") || !!w.androidBridge;
}

export type ConsentState = { canRequestAds: boolean; privacyOptionsRequired: boolean };

let ready: Promise<ConsentState> | null = null;

/** Inicializa AdMob y resuelve el consentimiento (una vez por sesión de la app). */
export function prepareAdmob(cfg: NonNullable<AdDecision["admob"]>): Promise<ConsentState> {
  if (!ready) {
    ready = (async () => {
      const { AdMob, AdmobConsentStatus, MaxAdContentRating } = await import("@capacitor-community/admob");
      const testDevices = cfg.testDevices;
      await AdMob.initialize({
        initializeForTesting: cfg.testing || testDevices.length > 0,
        testingDevices: testDevices,
        // Solo se piden anuncios a cuentas que indicaron 18 años o más (ver adDecision).
        tagForChildDirectedTreatment: false,
        tagForUnderAgeOfConsent: false,
        maxAdContentRating: MaxAdContentRating.Teen,
      });
      let info = await AdMob.requestConsentInfo({ testDeviceIdentifiers: testDevices });
      if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable) info = await AdMob.showConsentForm();
      return {
        canRequestAds: info.canRequestAds,
        privacyOptionsRequired: String(info.privacyOptionsRequirementStatus) === "REQUIRED",
      };
    })().catch((err) => {
      ready = null; // se reintenta en la próxima visita a la Biblioteca
      throw err;
    });
  }
  return ready;
}

/** Formulario de opciones de privacidad de Google (obligatorio ofrecerlo donde Google lo indique). */
export async function showAdPrivacyOptions(): Promise<void> {
  const { AdMob } = await import("@capacitor-community/admob");
  await AdMob.showPrivacyOptionsForm();
}

/** Consulta, sin mostrar nada, si hay que ofrecer las opciones de privacidad. */
export async function adPrivacyOptionsRequired(): Promise<boolean> {
  if (!isAndroidApp()) return false;
  try {
    const { AdMob } = await import("@capacitor-community/admob");
    const info = await AdMob.requestConsentInfo();
    return String(info.privacyOptionsRequirementStatus) === "REQUIRED";
  } catch {
    return false;
  }
}

export type NativeBannerHandle = { remove: () => Promise<void> };

/**
 * Banner adaptable anclado abajo. Nunca personalizado (npa). Devuelve un control para quitarlo al salir.
 * onLoaded recibe la altura en px para reservar el espacio debajo del contenido.
 */
export async function showNativeBanner(
  cfg: NonNullable<AdDecision["admob"]>,
  handlers: { onLoaded: () => void; onFailed: (code: number) => void; onSize: (heightPx: number) => void },
): Promise<NativeBannerHandle> {
  const { AdMob, BannerAdPluginEvents, BannerAdPosition, BannerAdSize } = await import("@capacitor-community/admob");
  const subs = await Promise.all([
    AdMob.addListener(BannerAdPluginEvents.Loaded, handlers.onLoaded),
    AdMob.addListener(BannerAdPluginEvents.FailedToLoad, (e) => handlers.onFailed(Number(e?.code ?? -1))),
    AdMob.addListener(BannerAdPluginEvents.SizeChanged, (s) => handlers.onSize(Number(s?.height ?? 0))),
  ]);
  await AdMob.showBanner({
    adId: cfg.bannerId,
    adSize: BannerAdSize.ADAPTIVE_BANNER,
    position: BannerAdPosition.BOTTOM_CENTER,
    margin: 0,
    isTesting: cfg.testing,
    npa: true,
  });
  return {
    remove: async () => {
      await Promise.all(subs.map((s) => s.remove().catch(() => undefined)));
      await AdMob.removeBanner().catch(() => undefined);
    },
  };
}
