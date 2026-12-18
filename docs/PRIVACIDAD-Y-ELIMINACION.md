# Privacidad, eliminación de cuenta y reportes de IA (requisitos de Google Play)

Implementado el 18-12-2026. Cubre tres requisitos obligatorios para publicar en Play.

## 1. URLs para Play Console

Con la web publicada en `APP_BASE_URL` (por ejemplo, `https://librovivo.nexovax.com`):

| Campo de Play Console | URL |
| --- | --- |
| Contenido de la app → **Política de privacidad** | `APP_BASE_URL/privacidad` |
| Seguridad de los datos → **Eliminación de datos → URL para solicitar que se elimine la cuenta** | `APP_BASE_URL/eliminar-cuenta` |

Ambas páginas son públicas (sin iniciar sesión) y nombran la app y al desarrollador (Nexovax LLC), como pide Play.

**URL declaradas hoy en Play Console** (despliegue de producción en Vercel, revisadas el 18-12-2026):

| Página | URL (idioma automático) |
| --- | --- |
| Política de privacidad | https://web-gamma-mauve-36.vercel.app/privacidad |
| Eliminar la cuenta | https://web-gamma-mauve-36.vercel.app/eliminar-cuenta |

Las dos páginas están en español, inglés, francés y portugués (Brasil). El idioma se elige así: parámetro `?lang=` › idioma guardado en la cuenta › cookie `lv_lang` › `Accept-Language` del navegador › español. En Play Console basta la URL sin parámetro; para enlazar un idioma fijo:

- `…/privacidad?lang=es`, `?lang=en`, `?lang=fr`, `?lang=pt-BR`
- `…/eliminar-cuenta?lang=es`, `?lang=en`, `?lang=fr`, `?lang=pt-BR`

Cada página lleva un selector de idioma y etiquetas `hreflang`. La versión en español de la política es la original y prevalece si hay diferencias. El texto de cada idioma está en `apps/web/src/app/privacidad/policy/` (un archivo por idioma, con una prueba que exige la misma estructura en los cuatro).

**Pendiente en producción (18-12-2026):** las dos páginas muestran «[correo de privacidad pendiente]» porque falta `PRIVACY_CONTACT_EMAIL` en las variables de Vercel (entorno Production). Hay que añadirla y volver a desplegar.

**Antes de publicar**, en el `.env` del servidor:

- `PRIVACY_CONTACT_EMAIL`: correo de privacidad de Nexovax LLC. Si falta, las páginas muestran «[correo de privacidad pendiente]».
- `PRIVACY_POLICY_DATE`: fecha de la versión vigente (AAAA-MM-DD). Cámbiala cada vez que cambies el texto de la política (`apps/web/src/app/privacidad/policy/`, en los cuatro idiomas).

La política declara: Google Analytics para Firebase, Firebase Crashlytics, Google AdMob (siempre no personalizado; formulario de consentimiento de Google donde la ley lo exige), FreeAI (solo con consentimiento), reconocimiento de voz nativo de Android (Libro Vivo recibe solo el texto), Supabase y Vercel. Si se añade o se quita un SDK o proveedor, hay que actualizar la política y la sección de Seguridad de los datos.

## 2. Eliminar la cuenta

- **En la app:** Ajustes → Eliminar cuenta. Pide la contraseña y marcar la casilla de confirmación (`DELETE /api/account`).
- **En la web, sin la app:** `/eliminar-cuenta`, con correo y contraseña (`POST /api/account/delete-request`, limitado a 5 intentos por minuto e IP). Responde igual si el correo no existe o la contraseña falla.
- **Sin contraseña:** la página remite al correo de privacidad; la eliminación manual se hace igual que la de la app (servicio `account.deleteAccount`), tras comprobar que el correo pertenece a la cuenta.

Qué pasa (`packages/core/src/services/account.ts`):

1. Al momento: se borran las sesiones, el correo se reemplaza (queda libre para registrarse de nuevo), la contraseña deja de servir, se retiran los consentimientos, los libros dejan de verse y se cancelan importaciones y traducciones pendientes.
2. En segundo plano (trabajo `purge_account` del trabajador): borra archivos y portadas del almacenamiento comprobando que ya no existen, con hasta 20 reintentos; luego borra la cuenta y, en cascada, libros, texto, progreso, conversaciones, actividades, traducciones, glosarios, categorías, cupos y sus trabajos.
3. Solo quedan métricas agregadas (nunca llevaron cuenta ni contenido) y los reportes de IA reducidos a motivo, tipo y fecha.

Sección **Seguridad de los datos** de Play: «Los usuarios pueden solicitar que se borren sus datos» → **Sí**.

## 3. Reportar respuestas de la IA

Cada respuesta de la conversación y cada actividad tiene un botón **Reportar** (bandera). Pide un motivo (ofensiva, peligrosa, sexual, incorrecta, spoiler, otro) y una nota opcional. Las traducciones ya tenían su propio reporte por pasaje.

- Se guarda una copia de lo reportado para revisarlo; se borra si se elimina el libro o la cuenta.
- Revisión del equipo, sin pantalla de administración:
  - `pnpm reportes:ia` muestra los reportes abiertos;
  - `pnpm reportes:ia todos` incluye los revisados;
  - `pnpm reportes:ia revisado <id>` marca uno como revisado.

## Migración

`db/migrations/0005_eliminar_cuenta_y_reportes_ia.sql`: columna `accounts.deleted_at`, tipo de trabajo `purge_account` y tabla `ai_reports` (con RLS activado, igual que las demás). Se aplica con `pnpm db:migrate`.

`db/migrations/0006_idiomas_interfaz.sql` (18-12-2026): amplía `accounts.ui_locale` a `es`, `en`, `fr` y `pt-BR`. **Hay que aplicarla en Supabase (`pnpm db:migrate`) antes de desplegar** la versión con los cuatro idiomas; sin ella, elegir inglés o francés en Ajustes da error y las cuentas nuevas se registran en español (el registro no falla).
