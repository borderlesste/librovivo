# Cliente Android — banner de AdMob preparado con unidades de demostración

> Estado: **preparado, no compilado.** El cliente Android se genera y prueba después de validar el MVP web (especificación v1.3, §7). Este directorio deja fijadas las decisiones y la configuración de prueba para que el banner se integre sin tocar la lógica de producto. **No se crearon cuentas de AdMob ni se usan identificadores reales.**

## Identificadores de demostración (solo pruebas)

Fuente: [Habilitar anuncios de prueba (Android)](https://developers.google.com/admob/android/test-ads), consultada el 17-12-2026.

| Uso | ID de demostración |
|---|---|
| Banner adaptable (recomendado) | `ca-app-pub-3940256099942544/9214589741` |
| Banner de tamaño fijo | `ca-app-pub-3940256099942544/6300978111` |
| ID de app de ejemplo (`APPLICATION_ID` del manifiesto) | `ca-app-pub-3940256099942544~3347511713` — verifica en la guía de inicio rápido de AdMob antes de usarlo |

Los mismos valores están en [`admob-demo.properties`](admob-demo.properties). Los emuladores Android ya cuentan como dispositivos de prueba. Antes de publicar hay que **reemplazar** los IDs de demostración por los propios y quitar el código de dispositivos de prueba; eso queda fuera de esta entrega.

## Reglas de producto (iguales a la web)

1. **Un solo banner**, etiquetado «Publicidad», en la **Biblioteca**, después del acceso «En lectura» y separado de «Importar EPUB», de las portadas y de todos los botones.
2. **Nunca** en el lector, al pasar de página, en la conversación, en el selector de idioma ni en la actividad. Sin pantalla completa, sin recompensados, sin pop-ups.
3. **Privacidad primero:** antes de pedir un anuncio, consulta `GET /api/ads/decision`. Solo si `request === true` se carga el banner. La respuesta ya considera la audiencia (adulto confirmado) y `ADS_MODE`. No existe opción de usuario para desactivar el anuncio (decisión del dueño, 17-12-2026).
   - Integra el SDK de consentimiento (UMP) de Google y respeta su resultado por región **además** de la decisión del servidor. Si el usuario no consiente, se piden anuncios limitados/no personalizados (no se quita el anuncio). Ver [privacidad de AdMob](https://developers.google.com/admob/android/privacy).
   - Solicitud **no personalizada** (`npa=1`); `setTagForChildDirectedTreatment` y `setTagForUnderAgeOfConsent` según revisión de audiencia; nunca segmentación infantil sin revisión específica.
4. **No se envía a la red publicitaria** ningún título, categoría privada, archivo, consulta, texto, audio, traducción ni identificador de cuenta de Libro Vivo. No se usan palabras clave ni URLs de contenido en la solicitud.
5. **Sin bloqueo:** si no hay anuncio, no hay consentimiento aplicable, falla el SDK o no hay red, el bloque no aparece y nada de la app se bloquea.
6. **Sin toques accidentales:** no reservar espacio mientras carga; si llega el anuncio, insertarlo con una breve protección de toques en la lista (como la web: 600 ms). Si no carga, nunca aparece, así que no hay saltos.
7. Registra solo estado y demora (`POST /api/ads/event` con `loaded | no_fill | error | timeout | offline`).

## Boceto de integración (Kotlin, referencia)

```kotlin
// Solo si el servidor lo permite y el consentimiento (UMP) lo admite.
if (decision.request && consentInformation.canRequestAds()) {
    val extras = Bundle().apply { putString("npa", "1") }
    val request = AdRequest.Builder()
        .addNetworkExtrasBundle(AdMobAdapter::class.java, extras)
        .build() // sin palabras clave ni URL de contenido
    adView.adUnitId = BuildConfig.ADMOB_BANNER_ID // demo en debug
    adView.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(context, widthDp))
    adView.adListener = object : AdListener() {
        override fun onAdLoaded() { container.isVisible = true; guardTouches(600) }
        override fun onAdFailedToLoad(e: LoadAdError) { container.isVisible = false }
    }
    adView.loadAd(request)
}
```

## Antes de activar anuncios reales (no en esta entrega)

- Autorización explícita del responsable del producto.
- Revisión de [anuncios en Google Play](https://support.google.com/googleplay/android-developer/answer/9857753?hl=es), declaración «Contiene anuncios» y formulario de seguridad de los datos.
- Consentimiento AdMob/UMP configurado y probado por región.
- Medición de sostenibilidad: hoy no hay evidencia de que los anuncios cubran el costo de IA.
