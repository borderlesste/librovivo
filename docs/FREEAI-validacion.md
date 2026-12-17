# FreeAI — lista de validación antes de habilitar libros reales (sección 8)

Verificación documental: 17-12-2026. La página pública de FreeAI indica la URL base `https://www.freeai.com/api/v1`, un ejemplo con el SDK compatible con OpenAI (`chat.completions.create`), un token creado en Settings → API y un límite anunciado de hasta 100 solicitudes por minuto por cuenta. **No** documenta embeddings, transcripción, audio ni un modo JSON, ni cómo fijar el proveedor efectivo. No se hizo ninguna solicitud autenticada, no se crearon cuentas ni claves.

## Qué está implementado

- `packages/core/src/ai/freeai.ts`: adaptador de servidor con URL fija, `FREEAI_API_KEY` solo en el servidor, `FREEAI_TEXT_MODEL` obligatorio (se rechaza `auto/...`), concurrencia y tope por minuto configurables (por defecto 2 y 40/min), tiempo de espera, reintentos acotados que respetan `Retry-After`, y **rechazo de cualquier respuesta cuyo `model` no coincida** con el autorizado. Sin cambio automático de modelo ni de servicio.
- Las citas usan referencias cortas (`P1…Pn`): el modelo nunca ve IDs internos y el servidor descarta cualquier cita fuera de la lista autorizada.
- Traducción validada por párrafo (cobertura de IDs, vacíos, cifras, longitud y glosario); lo que falla queda en original y etiquetado.
- Errores de acceso, saturación o salida inválida **no** gastan cupo del lector.
- Telemetría agregada: modelo observado, latencia, tokens, códigos de error; nunca texto.
- Búsqueda con el índice de texto de Postgres (no se asume endpoint de embeddings). Voz separada (transcripción por interfaz propia; lectura con la síntesis del dispositivo).
- Pruebas con doble local de `fetch`: URL y cabecera, mapeo de citas, `Retry-After`, modelo no autorizado, salida inválida, saturación persistente y traducción con cifras alteradas.

## Condiciones pendientes (bloqueos externos)

1. **Token de pruebas del dueño del proyecto.** Con él, y solo con los EPUB ficticios (`AI_TEXT_PROVIDER=freeai`, `AI_REAL_BOOKS_ENABLED=false`), verificar un modelo explícito:
   - EN→ES y PT-BR→ES (capítulos de *La isla de los faros* y *Tu primer huerto*); cifras, nombres y párrafos conservados.
   - Preguntas con cita, sin evidencia y de capítulos no leídos (deben abstenerse).
   - Estabilidad con carga pequeña; documentar capacidad real observada (no asumir 100/min).
2. **Términos por escrito** de FreeAI **y del proveedor/modelo efectivo**: uso comercial en una app gratuita con anuncios, tratamiento, retención, borrado y entrenamiento con prompts/archivos. Su política indica que recibe el contenido enviado y que algunos proveedores pueden entrenar con él.
3. Confirmar si se puede **fijar la ruta efectiva** y bloquear cambios de proveedor.

Mientras no se cumplan: mantener `AI_REAL_BOOKS_ENABLED=false`. El adaptador es intercambiable (`TextAI` en `packages/core/src/ai/types.ts`) para aprobar otro proveedor sin rehacer la app.

Fuentes: [API y límites anunciados](https://www.freeai.com/), [catálogo de modelos](https://www.freeai.com/models), [política de privacidad](https://www.freeai.com/privacy).
