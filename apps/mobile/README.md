# Libro Vivo para Android (Capacitor)

Cliente Android de Libro Vivo. Es un contenedor nativo que carga la app web (Next.js) desde `LV_APP_URL` y añade Firebase (Google Analytics con su configuración por defecto). Paquete: `com.nexovax.librovivo`.

## Requisitos (en tu PC)

- Node 24 o superior (Capacitor 9) y `pnpm install` en la raíz.
- Android Studio reciente con el SDK de Android 37 (`compileSdk 37`, `minSdk 26`) y su JDK incluido.
- `apps/mobile/android/app/google-services.json` de tu proyecto de Firebase (no se sube a git: está en `.gitignore`).

## Probar en tu teléfono (red local)

1. En el `.env` de la raíz, con la IP de tu PC en la red local (`ipconfig` → «Dirección IPv4»):
   ```
   LV_APP_URL=http://192.168.1.50:3000
   APP_BASE_URL=http://192.168.1.50:3000
   ```
   `APP_BASE_URL` debe coincidir porque la API rechaza peticiones de otro origen.
2. Arranca la web y el trabajador: `pnpm dev` y `pnpm worker`. Si Windows pregunta, permite Node en redes privadas.
3. `pnpm android:sync` (escribe la URL en el proyecto Android y permite HTTP solo si la URL es `http:`).
4. `pnpm android:open` → Android Studio → elige tu teléfono → **Run**.

Para producción, `LV_APP_URL` debe ser la URL `https` donde publiques la web, y después se genera el AAB firmado desde Android Studio (**Build → Generate Signed App Bundle**).

## Firebase

- `android/build.gradle`: plugin `com.google.gms:google-services:4.6.0`.
- `android/app/build.gradle`: `firebase-bom:35.3.0`, `firebase-analytics` y `firebase-crashlytics` (plugin `firebase-crashlytics-gradle:3.0.8`). Crashlytics registra cierres inesperados del contenedor nativo; los errores dentro de la web no llegan ahí. El plugin se aplica solo si existe `app/google-services.json`; si falta, Gradle avisa y Firebase no se configura.
- Ver eventos en tiempo real: `adb shell setprop debug.firebase.analytics.app com.nexovax.librovivo` y abre **DebugView** en la consola de Firebase.
- Analytics recoge datos de uso y del dispositivo, incluido el identificador de publicidad (permiso `AD_ID`). Hay que declararlo en la sección **Seguridad de los datos** de Play Console (ver `docs/PLAY-STORE.md`). La app lo indica en Ajustes cuando se usa desde Android.

## Iconos y pantalla de inicio

Salen del logo (`assets/icono.svg` y `assets/icono-primer-plano.svg`). Si cambias el logo: `pnpm android:iconos`.

## Voz

El WebView de Android no trae la Web Speech API, así que la voz usa plugins nativos (la web los detecta con `Capacitor.isPluginAvailable` y, si el APK instalado no los tiene, oculta la función):

- **Preguntas por voz:** `@capacitor-community/speech-recognition` 9.0.0, con el reconocimiento de voz del sistema (gratis). Añade el permiso `RECORD_AUDIO`, que se pide solo al tocar el micrófono. Máximo 30 s; el texto se revisa antes de enviarlo. Libro Vivo no recibe el audio. Necesita un servicio de reconocimiento instalado (la app de Google en casi todos los teléfonos).
- **Escuchar el capítulo y las respuestas:** `@capacitor-community/text-to-speech` 9.0.0, con el motor de texto a voz del sistema. Las voces se eligen entre las instaladas en el teléfono.
- Tras cambiar plugins: `pnpm install` y `pnpm android:sync` (regenera `capacitor.settings.gradle` y `app/capacitor.build.gradle`).
- En la web (navegador) la lectura usa la Web Speech API; el micrófono solo aparece si el servidor puede transcribir (hoy, la demostración con los libros de muestra).

## Anuncios (AdMob)

Integrados con `@capacitor-community/admob`. Con `ADS_MODE=test` se ven anuncios de prueba de Google. Los pasos para activar los reales están en [ADMOB.md](ADMOB.md).
