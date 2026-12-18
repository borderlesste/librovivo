# Anuncios reales con AdMob (cliente Android)

El código ya está listo: solo falta lo que depende de tu cuenta. Mientras no completes estos pasos, usa `ADS_MODE=test`: se ven anuncios de prueba de Google, que no generan ingresos ni ponen en riesgo tu cuenta.

## Cómo funciona

- **Modos (`ADS_MODE` en `.env`):**
  - `mock`: banner simulado en la web.
  - `test`: AdMob en la app de Android con los IDs de prueba de Google.
  - `live`: AdMob con tu bloque real (`ADMOB_BANNER_ID`).
  - `off`: sin anuncios.

  Fuera de la app, en un navegador normal, nunca hay anuncios reales.
- **Un solo banner:** adaptable, anclado abajo, solo mientras se ve la **Biblioteca**, con la etiqueta «Publicidad» encima y el espacio reservado para no tapar contenido. Se quita al salir de la Biblioteca. Nunca en el lector, la conversación, el idioma ni la actividad.
- **Nunca personalizado:** las solicitudes van con `npa`. No se envía ningún dato de libros, preguntas ni de la cuenta.
- **Menores:** solo se piden anuncios a cuentas que indicaron 18 años o más; a los menores nunca.
- **Consentimiento de Google (UMP):** antes del primer anuncio se muestra el mensaje de consentimiento donde la ley lo exige (por ejemplo, en Europa). Si el usuario no acepta, Google sirve anuncios limitados. En Ajustes aparece «Opciones de privacidad de anuncios» solo donde Google lo exige; no sirve para quitar el anuncio.
- **Código:**
  - `apps/web/src/lib/admob.ts` y `apps/web/src/components/AdBanner.tsx`: la parte web.
  - `packages/core/src/services/ads.ts`: la decisión y `app-ads.txt`.
  - `apps/mobile/android/app/build.gradle` y `AndroidManifest.xml`: el ID de la app.

## Pasos para activar anuncios reales

1. **Cuenta de AdMob** ([admob.google.com](https://admob.google.com)) con tus datos de pago e impuestos.
2. **Añade la app** en AdMob: Android, nombre «Libro Vivo» (luego enlázala con Google Play). Copia el **ID de app** (`ca-app-pub-…~…`).
3. Crea `apps/mobile/admob.properties` (a partir de `admob.properties.example`) con `ADMOB_APP_ID=` ese ID. No se sube a git. Si falta, Gradle avisa y usa el ID de prueba.
4. **Crea un bloque de anuncios de tipo Banner**. Copia su ID (`ca-app-pub-…/…`) y ponlo en `.env` como `ADMOB_BANNER_ID`.
5. **Privacidad y mensajes** en AdMob: crea el mensaje de consentimiento de la UE (RGPD) y el de los estados de EE. UU. Así es como la app recibe el formulario de consentimiento de Google.
6. **app-ads.txt:**
   - Pon `ADMOB_PUBLISHER_ID=pub-…` en `.env` (el número de tu ID de editor, en AdMob → Configuración).
   - La web lo publica en `https://TU-DOMINIO/app-ads.txt`.
   - Ese dominio tiene que ser el «sitio web del desarrollador» de la ficha de Google Play.
7. **Dispositivos de prueba:** pon en `ADMOB_TEST_DEVICES` el ID de tu teléfono (sale en Logcat la primera vez que se pide un anuncio). Tu teléfono seguirá recibiendo anuncios de prueba. **Nunca toques anuncios reales de tu propia app**: AdMob puede suspender la cuenta.
8. **Play Console:**
   - Activa «Contiene anuncios».
   - En «Seguridad de los datos», declara el ID de publicidad y los datos que recogen AdMob y Firebase Analytics (ver `docs/PLAY-STORE.md`).
   - Público objetivo: si incluyes menores de 13 años se aplican las políticas de familias, que esta configuración no cubre.
9. **Activa:** `ADS_MODE=live` en `.env` del servidor, `pnpm android:sync` y genera el AAB firmado. El servidor se niega a arrancar si `ADS_MODE=live` no tiene `ADMOB_BANNER_ID` o si este es un ID de prueba.

## IDs de prueba de Google (ya configurados)

| Uso | ID |
|---|---|
| ID de app (por defecto en Gradle) | `ca-app-pub-3940256099942544~3347511713` |
| Banner adaptable (`ADS_MODE=test`) | `ca-app-pub-3940256099942544/9214589741` |

Fuente: [Habilitar anuncios de prueba](https://developers.google.com/admob/android/test-ads).
