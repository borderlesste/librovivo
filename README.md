# Libro Vivo — MVP web (v1.3, gratis con anuncios de prueba)

App web móvil que convierte cada EPUB sin DRM o PDF con texto seleccionable que sube el usuario en una experiencia **privada** de lectura, conversación con citas, traducción por capítulo y práctica. Es gratis para el usuario; la publicidad es **simulada** (anuncios de prueba) y no hay cobros.

> Estado: desarrollo local. **Nada está publicado ni desplegado**, no se crearon cuentas externas y no se usan credenciales de producción. Ver [docs/INFORME.md](docs/INFORME.md).

Los archivos de diseño que ya estaban en esta carpeta (`01…06-*.png`, `icono-512.png`, `grafico-funciones-1024x500.png`, `logo-editable.svg`, `LEEME.md` y la especificación) se dejaron intactos.

## Estructura

```
apps/web        Next.js 15 (App Router) + TypeScript: pantallas y API REST (/api/*)
apps/worker     Trabajador separado del servidor web: importación, traducción y purga
packages/core   Dominio: EPUB, lectura, cupos, IA (adaptador FreeAI + doble de demo), servicios, pruebas
db/migrations   Esquema SQL de Postgres
samples         Dos EPUB ficticios de demostración (y el script que los genera)
android         Preparación del banner AdMob con unidades de demostración (cliente aún no compilado)
tests/e2e       Recorrido de aceptación en navegador (Playwright, Python)
docs            Informe de entrega, validación de FreeAI y notas para Google Play
```

## Requisitos

- Node.js 22.9 o superior y pnpm 10 (`corepack enable`).
- Postgres 16 (propio o con `docker compose up -d`, que también crea la base `librovivo_test` y un MinIO opcional), **o Supabase** para la base y el almacenamiento: ver [docs/SUPABASE.md](docs/SUPABASE.md). Las pruebas siempre usan un Postgres local.

## Puesta en marcha (Windows PowerShell; en macOS/Linux usa `cp` en lugar de `copy`)

```powershell
corepack enable
pnpm install
copy .env.example .env          # revisa DATABASE_URL
docker compose up -d            # o usa tu Postgres
pnpm db:migrate
pnpm infra:verificar            # base, SSL, tablas cerradas a la API pública y almacenamiento
pnpm dev                        # terminal 1 → http://localhost:3000
pnpm worker                     # terminal 2 (procesa importaciones y traducciones)
```

Crea una cuenta en `/acceso` y, con la biblioteca vacía, pulsa **«Probar con un libro de muestra»**. Con `AI_TEXT_PROVIDER=mock`, la conversación, la traducción, las actividades y la voz funcionan **solo** con los dos libros de muestra, y las respuestas se marcan como «Respuesta simulada (demo)». Un EPUB propio se importa y se lee con normalidad, pero no recibe respuestas falsas: la IA para libros reales está detrás de `AI_REAL_BOOKS_ENABLED=false` y, cuando se activa, cada usuario debe aceptar el aviso de FreeAI (sección 8).

Producción local: `pnpm build` y luego `pnpm start` + `pnpm worker`.

## Pruebas

```powershell
pnpm test        # 91 pruebas: unidad + aceptación contra Postgres real (usa TEST_DATABASE_URL, se borra en cada ejecución)
pnpm typecheck
pnpm e2e         # con la app y el trabajador en marcha; requiere: pip install playwright; python -m playwright install chromium
```

FreeAI (en tu equipo, con tu token en `.env`): `pnpm freeai:probar` y `pnpm freeai:validar` → informe en `docs/freeai-resultados-AAAA-MM-DD.md`. Pasos en [docs/FREEAI-validacion.md](docs/FREEAI-validacion.md).

`pnpm samples:build` vuelve a generar `samples/la-isla-de-los-faros.epub` y `samples/tu-primer-huerto.epub`.

## Configuración clave (`.env`)

| Variable | Valor por defecto | Nota |
|---|---|---|
| `AI_TEXT_PROVIDER` | `mock` | `freeai` activa el adaptador servidor (URL fija `https://www.freeai.com/api/v1`) |
| `AI_REAL_BOOKS_ENABLED` | `false` | IA con libros reales; además cada usuario acepta el aviso de FreeAI ([docs/FREEAI-validacion.md](docs/FREEAI-validacion.md)) |
| `FREEAI_API_KEY` / `FREEAI_TEXT_MODEL` | — | Solo en el `.env` del servidor; la API gratuita solo acepta `auto/coding:free` |
| `FREEAI_ALLOW_AUTO_ROUTE` | `false` | `true` para permitir rutas automáticas (FreeAI elige y puede cambiar el modelo) |
| `AI_CONSENT_VERSION` | `2026-12-17` | Versión del aviso; cambiarla vuelve a pedir el consentimiento |
| `ADS_MODE` | `mock` | `off` · `mock` (simulado en la web) · `test` (AdMob de prueba en Android) · `live` (anuncios reales, ver [apps/mobile/ADMOB.md](apps/mobile/ADMOB.md)) |
| `ADMOB_BANNER_ID` / `ADMOB_PUBLISHER_ID` / `ADMOB_TEST_DEVICES` | — | Bloque de banner real (obligatorio con `live`), ID de editor para `/app-ads.txt` y teléfonos de prueba |
| `STORAGE_DRIVER` | `local` | `s3` para almacenamiento compatible (MinIO, R2, S3) |
| `AI_MONTHLY_LIMITS` | `false` | Límites mensuales de IA desactivados (FreeAI no cobra); `true` solo con un proveedor de pago |
| `QUOTA_*` | 5 · 5 · 20 · 3 · 2000 · 5 | Por mes UTC. Libros activos, importaciones y voz siempre; preguntas, palabras y actividades solo con `AI_MONTHLY_LIMITS=true` |

## Seguridad y privacidad (resumen)

- Toda lectura/escritura verifica titularidad en el servidor; un recurso ajeno responde 404.
- Archivos en almacenamiento privado; la portada se sirve solo al dueño. El HTML del EPUB se convierte en texto plano: no se ejecutan scripts ni se cargan recursos remotos; la política CSP bloquea orígenes externos. De un PDF solo se extrae el texto (pdf.js sin `eval`, en el trabajador); los escaneos y los PDF protegidos se rechazan.
- Mutaciones protegidas con cabecera propia + comprobación de origen (CSRF) y cookie de sesión `HttpOnly`/`SameSite=Lax` (`Secure` cuando `APP_BASE_URL` es https). Contraseñas con scrypt.
- «Sin spoilers» filtra **antes** de generar; las citas se verifican en servidor contra los pasajes autorizados de esa consulta.
- Métricas solo agregadas (códigos, latencias, conteos): nunca títulos, textos, preguntas, respuestas ni audio. El audio de voz se procesa en memoria y no se guarda.
- Anuncios: un único banner de prueba en la Biblioteca; nunca en lector, chat, idioma ni actividad; no se envía ningún dato de cuenta o contenido.
