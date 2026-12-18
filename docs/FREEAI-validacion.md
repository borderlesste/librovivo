# FreeAI — políticas, implementación y validación (sección 8, revisada)

Revisión de las páginas públicas de FreeAI: 17-12-2026 ([inicio y API](https://www.freeai.com/), [modelos](https://www.freeai.com/models), [privacidad](https://www.freeai.com/privacy)). Sección 8 rehecha el 17-12-2026 por decisión del dueño del proyecto: se permiten la ruta automática y los libros reales, con consentimiento de cada usuario.

## Qué pasó en la prueba con el token (17-12-2026)

`pnpm freeai:probar` con 12 modelos con nombre: todos respondieron HTTP 400 «X is not on the free list. Use auto/coding:free.». La API gratuita solo atiende la ruta automática `auto/coding:free`. Por eso se rehízo la sección 8.

## Lo que dicen las políticas publicadas y cómo se cubre

| Tema | Qué publica FreeAI | En Libro Vivo |
|---|---|---|
| Costo | 0 US$ por solicitud. | Sin bloqueo. |
| API | `https://www.freeai.com/api/v1`, compatible con OpenAI; hasta **100 solicitudes/min por cuenta**. | URL fija; tope configurable, nunca más de 99/min. |
| Términos de servicio | No hay términos publicados. | Riesgo aceptado por el dueño; se informa al usuario en el aviso. |
| Privacidad | El proveedor que responde recibe el contenido; algunos pueden entrenar con él; se guarda hasta que se borra; no para menores de 13 años. | Aviso y consentimiento por cuenta con confirmación de 13+ años; solo se envían los pasajes necesarios, sin datos de cuenta ni secretos. |
| Ruta automática | `auto/coding:free` elige un modelo con capacidad y cambia cuando se agota. | Permitida solo con `FREEAI_ALLOW_AUTO_ROUTE=true`; el modelo observado se registra (`ai.auto_route_model`). Sin respaldo en otros servicios. |

## Implementado en el código

- `packages/core/src/ai/freeai.ts`: URL fija, clave solo en servidor, ruta automática solo con permiso explícito (con un modelo fijo se sigue rechazando cualquier respuesta de otro modelo), concurrencia y tope por minuto, tiempo de espera, reintentos con `Retry-After`, errores claros (401/403 token, 404 modelo retirado, 400 con el motivo de FreeAI saneado).
- `packages/core/src/ai/index.ts`: `resolveForBook()` decide por libro — muestras: siempre; libros reales: `AI_REAL_BOOKS_ENABLED=true` + proveedor `freeai` + consentimiento vigente de la cuenta.
- `packages/core/src/services/consent.ts` y migración `0003_consentimiento_ia.sql`: fecha, versión del aviso y confirmación de edad. API `GET/PUT/DELETE /api/ai/consent`.
- Interfaz: tarjeta de aviso en conversación, traducción y actividades; sección «IA en tus libros» en Ajustes para aceptar o retirar.
- Pruebas: `freeai.test.ts` (ruta automática, tope, errores, validador) y `consent.test.ts` (sin consentimiento no sale nada ni se cobra cupo, edad obligatoria, retirar corta la cola, nueva versión del aviso).

## Cómo activarlo (en tu equipo)

1. En `.env` de la raíz (nunca en un chat ni en git): `AI_TEXT_PROVIDER=freeai`, `FREEAI_API_KEY=<tu token>`, `FREEAI_TEXT_MODEL=auto/coding:free`, `FREEAI_ALLOW_AUTO_ROUTE=true`.
2. `pnpm db:migrate` (aplica la 0003).
3. `pnpm freeai:probar` → debe marcar ✔ en `auto/coding:free`.
4. `pnpm freeai:validar` → informe en `docs/freeai-resultados-AAAA-MM-DD.md` con traducción EN→ES y PT-BR→ES, citas, preguntas sin evidencia, saturación, latencias y los modelos que respondieron.
5. Con el informe aprobado: `AI_REAL_BOOKS_ENABLED=true` y reinicia `pnpm dev` y `pnpm worker`. Cada usuario verá el aviso la primera vez que use la IA con un libro propio.

## Tiempos de espera

La ruta automática puede tardar (13 s para «di listo» el 17-12-2026) y en la primera validación la actividad agotó el tiempo. Ahora las respuestas del chat usan `FREEAI_TIMEOUT_MS` (30 s) y las actividades y traducciones `FREEAI_LONG_TIMEOUT_MS` (90 s). Un tiempo agotado se reintenta una vez, y a cada actividad se envían como máximo unos 9000 caracteres del capítulo, repartidos de principio a fin.

## Formato de las respuestas

Los modelos gratuitos de la ruta automática no siempre devuelven el JSON exacto. La app tolera las variaciones frecuentes: razonamiento `<think>` antes de la respuesta, bloques markdown, comas finales, claves en español o portugués, opciones con «A)», respuesta correcta como letra, texto o número contado desde 1, y citas como «[P3]». Las preguntas que no se pueden usar se descartan una a una. Si la salida sigue sin servir, se pide una vez más con un recordatorio estricto; si vuelve a fallar, el lector ve un mensaje con «Intentar de nuevo», la API responde 502 (fallo del proveedor) y no se descuenta cupo.

## Riesgos aceptados

FreeAI no publica términos de uso comercial; el contenido llega a FreeAI y al proveedor que responda, y algunos pueden entrenar con él; con la ruta automática no se sabe de antemano qué modelo responderá y la calidad puede variar entre solicitudes. El límite de 100/min es anunciado, no garantizado. El adaptador es intercambiable si más adelante se cambia de proveedor.
