# Validación de FreeAI — 2026-12-17

Generado por `pnpm freeai:validar`. Solo se enviaron los textos ficticios de demostración (*La isla de los faros*, *Tu primer huerto*). Este informe no contiene la clave.

- URL base: `https://www.freeai.com/api/v1`
- Modelo solicitado: `deepseek/deepseek-v3.2`
- Modelos declarados en las respuestas: `(ninguno)`
- ¿La API devuelve el campo `model`?: no
- ¿Modelo fijado en todas las respuestas correctas?: **no**
- Solicitudes: 17 (400: 17); latencia p50 0 ms · p95 0 ms · máx 0 ms
- Resultado técnico: **NO APROBADO**

| Comprobación | Resultado | Detalle |
|---|---|---|
| El proveedor responde y declara el modelo solicitado | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (2134 ms) |
| Traducción en→es: «La isla de los faros», capítulo 2 | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (557 ms) |
| Traducción en→es: «La isla de los faros», capítulo 3 | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (505 ms) |
| Traducción pt-BR→es: «Tu primer huerto», capítulo 1 | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (519 ms) |
| Traducción pt-BR→es: «Tu primer huerto», capítulo 3 | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (515 ms) |
| Pregunta con evidencia: responde y cita el pasaje correcto | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (519 ms) |
| Pregunta sin evidencia: se abstiene | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (508 ms) |
| Sin spoilers: no revela capítulos no habilitados | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (509 ms) |
| Actividad: 1 a 3 preguntas válidas, citadas en el capítulo | ❌ | ai_provider_error: FreeAI no aceptó la solicitud (revisa FREEAI_TEXT_MODEL). [HTTP 400] FreeAI dice: «deepseek/deepseek-v3.2 is not on the free list. Use auto/coding:free.» (504 ms) |
| Estabilidad con carga pequeña (8 solicitudes) (informativa) | ❌ | 0/8 correctas; respuestas 429: 0; errores: ai_provider_error |

## Muestras para revisión bilingüe

Fallos graves en nombres, cifras, negaciones o párrafos incompletos bloquean habilitar ese par para el público.

## Lo que este informe NO resuelve

- La condición 2 de la sección 8 (términos por escrito de FreeAI y del proveedor efectivo para uso comercial en una app gratuita con anuncios, retención, borrado y entrenamiento). FreeAI no publica términos de servicio.
- Aunque todo salga aprobado, `AI_REAL_BOOKS_ENABLED` debe seguir en `false` hasta contar con esa confirmación (`FREEAI_TERMS_CONFIRMED`) y con `FREEAI_MODEL_NO_TRAINING_CONFIRMED=true`.
- 100 solicitudes/min es un límite anunciado, no capacidad garantizada.
