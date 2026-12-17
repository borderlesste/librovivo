# FreeAI — políticas, implementación y validación (sección 8)

Revisión de las páginas públicas de FreeAI: 17-12-2026 ([inicio y API](https://www.freeai.com/), [modelos](https://www.freeai.com/models), [privacidad](https://www.freeai.com/privacy), [reglas de publicidad](https://www.freeai.com/advertise/rules)).

## Lo que dicen las políticas publicadas

| Tema | Qué publica FreeAI | Consecuencia en Libro Vivo |
|---|---|---|
| Costo | Cada solicitud cuesta 0 US$; funciona con los niveles gratuitos de decenas de proveedores. | El costo no es un bloqueo. |
| API | URL base `https://www.freeai.com/api/v1`, compatible con OpenAI; token en Settings → API; sin tope diario; hasta **100 solicitudes/min por cuenta**. | URL fija en el código; tope configurable que nunca pasa de 99/min. |
| Términos de servicio | **No hay términos publicados.** El uso comercial y el uso de las respuestas en productos para terceros no están tratados. | Condición 2 sin resolver con documentos públicos: hace falta confirmación **escrita**. |
| Privacidad | El proveedor gratuito que responde **recibe el chat y sus archivos**; algunos proveedores pueden entrenar con lo que reciben (el catálogo lo indica por modelo); los datos se guardan hasta que se borran. Indica «no pegues secretos» y que no está pensado para menores de 13 años. | Solo se envían pasajes necesarios, sin datos de cuenta ni secretos; aviso visible al usuario cuando la IA es FreeAI; el modelo no debe estar marcado «May train on prompts». |
| Catálogo | 388 modelos de 63 proveedores; ninguno aparece como «Terms allow it» por modelo: los proveedores figuran como «Terms: caution» o «Terms unclear». La disponibilidad cambia. | Ningún modelo queda aprobado solo por estar en el catálogo. Un modelo retirado da error; no hay sustitución automática. |
| Rutas automáticas | `auto/coding:free` (ejemplo de código), `auto:free`, `auto`, `kilo-auto/free`, `openrouter/free`: eligen un modelo con capacidad y pasan a otro cuando se agota. | Todas se rechazan. Se exige un modelo explícito. |
| Modelo efectivo | La interfaz muestra qué modelo respondió; para la API no se documenta si nombrar un modelo impide el cambio. | Cada respuesta se descarta si el campo `model` no coincide con el modelo configurado (o falta). El validador mide si el modelo queda fijado. |

## Implementado en el código

- `packages/core/src/ai/freeai.ts`: URL fija; clave solo en el servidor; modelo explícito (se rechaza cualquier ruta automática del catálogo); concurrencia y tope por minuto (máx. 99); tiempo de espera; reintentos acotados que respetan `Retry-After`; mensajes claros para 401/403 (token), 404 (modelo retirado) y 400 (modelo no aceptado); se rechaza toda respuesta sin el modelo autorizado y se registra el modelo observado en métricas agregadas; nunca cambia de modelo ni de servicio.
- `packages/core/src/ai/index.ts` → `realBooksBlockers()`: los libros reales solo usan FreeAI si `AI_REAL_BOOKS_ENABLED=true` **y** `FREEAI_TERMS_CONFIRMED` tiene la fecha y referencia de la confirmación escrita **y** `FREEAI_MODEL_NO_TRAINING_CONFIRMED=true`. Si falta algo, la lectura sigue igual y la IA no recibe el libro (no hay fallback ni «consentimiento» como sustituto).
- Aviso al usuario en la conversación y en el panel de traducción cuando el proveedor es FreeAI.
- `pnpm freeai:modelos` y `pnpm freeai:validar` (`packages/core/src/ai/freeai-cli.ts`, `freeai-validation.ts`).
- Pruebas: `packages/core/test/freeai.test.ts` (rutas automáticas, tope, errores HTTP, ausencia del campo `model`, bloqueos de libros reales y validador completo contra un servidor simulado).

## Cómo validar con tu token (en tu equipo)

1. En `.env` de la raíz (nunca en un chat ni en git): `FREEAI_API_KEY=<tu token>` y `AI_TEXT_PROVIDER=freeai`. Deja `AI_REAL_BOOKS_ENABLED=false`.
2. Elige un **modelo de texto multilingüe explícito** en [freeai.com/models](https://www.freeai.com/models) **sin** la marca «May train on prompts». `pnpm freeai:modelos` lista lo que expone la API, si ofrece `/models`. Pon el ID exacto en `FREEAI_TEXT_MODEL`. `auto/coding:free` no sirve.
3. Si no sabes qué identificador acepta la API (FreeAI no documenta el formato del campo `model`), ejecuta `pnpm freeai:probar` (prueba una lista de candidatos sin marca de entrenamiento) o `pnpm freeai:probar <id1> <id2>`. Cada prueba es una solicitud mínima sin texto de libros y muestra el estado HTTP, el motivo que da FreeAI y el modelo declarado. Sirve solo un identificador marcado con ✔ (aceptado y con el modelo fijado).
4. Ejecuta `pnpm freeai:validar`. Usa solo los EPUB ficticios y genera `docs/freeai-resultados-AAAA-MM-DD.md` con:
   - Si la API devuelve el campo `model` y si el modelo queda fijado en todas las respuestas.
   - Traducción EN→ES y PT-BR→ES (cifras, nombres y párrafos), con las muestras para la revisión bilingüe.
   - Pregunta con cita exacta, pregunta sin evidencia, sin spoilers y actividad.
   - Carga pequeña, respuestas 429 y latencias p50/p95.
5. Si sale **NO APROBADO**, prueba otro modelo explícito. Si ningún modelo queda fijado (FreeAI cambia de modelo o no lo declara), FreeAI no cumple la sección 8 para contenido real.
6. Con el informe aprobado puedes usar FreeAI en la demo (libros de muestra) con `AI_TEXT_PROVIDER=freeai`.

## Lo que sigue bloqueado (externo)

- **Condición 2:** confirmación escrita de FreeAI **y** del proveedor del modelo elegido sobre uso comercial en una app gratuita con anuncios, retención, borrado y entrenamiento. FreeAI no publica términos. Sin eso, `FREEAI_TERMS_CONFIRMED` queda vacío y ningún libro real sale hacia FreeAI.
- **Edad mínima:** FreeAI no está pensado para menores de 13 años. Antes de abrir libros reales a terceros, añade una verificación de edad en el registro y revisa la política de privacidad de Libro Vivo (el contenido llega a FreeAI y al proveedor).
- El límite de 100/min es anunciado, no capacidad garantizada; ajusta los cupos con los datos del informe.
