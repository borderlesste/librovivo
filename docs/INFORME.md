# Informe de entrega — Libro Vivo MVP v1.3

Fecha: 17-12-2026 · Rama: `main` · Sin despliegue, sin cuentas externas, sin credenciales de producción, sin publicidad real.

## Qué funciona

**Biblioteca (§2.1).** Importar EPUB con explicación de formato y procesamiento, confirmación de derechos y validación en servidor; estados «Preparando», «Listo», «No se pudo importar» con motivo y reintento (solo para fallos técnicos). «En lectura» (abiertos y no terminados, el más reciente primero), «Todos mis libros» agrupado por categoría principal en cuadrícula de 2 columnas (3 en escritorio), grupos alfabéticos con «Sin categoría» al final, títulos ordenados sin distinguir mayúsculas ni acentos, conteos, buscador por título/autor, selector de categoría y filtros de progreso combinables, «No hay libros que coincidan». Categorías iniciales, categorías privadas (crear, renombrar, eliminar → «Sin categoría» sin perder progreso), tema del EPUB solo si coincide de forma inequívoca, decisión manual prioritaria. Estado vacío con importación y libros de muestra (no gastan cupo de importación ni cuentan como libro activo).

**Ficha (§2.2).** Portada (o neutra), autor solo si existe, categoría editable, porcentaje, índice con «Aún no leído / En lectura / Leído», continuar desde el ancla o desde el comienzo; tocar un capítulo navega sin confirmar nada. Eliminar con confirmación.

**Lector (§2.3).** Texto real saneado, paginación por medición (cambia con pantalla, letra o idioma) y persistencia por **ancla de pasaje**. Barra «‹ Anterior · Página X de Y · Siguiente ›» fija abajo. Posición de reanudación e intervalos confirmados por separado: solo «Siguiente» confirma la página vista; saltos por índice, búsqueda o cita no confirman; sin doble conteo; el porcentaje es texto confirmado. Fin de capítulo con «Continuar» o «Hacer la práctica»; fin de libro sin inventar capítulo, distinguiendo «llegaste al final» de «terminaste». Menú «Aa» con tamaño de letra e «Idioma de lectura». Selección → «Explicar pasaje». Citas abren el pasaje resaltado sin mover la reanudación, con «Volver a la conversación» / «Volver a donde leía». Búsqueda dentro del libro.

**Conversación (§2.4).** «Sin spoilers» activo por defecto, filtro **antes** de generar (solo intervalos confirmados; para explicar, solo el fragmento seleccionado). Desactivarlo pide confirmación; al reactivarlo, el historial generado con spoilers no entra al modelo y se muestra aparte, oculto. Citas estructuradas verificadas en servidor; abstención «No encuentro respaldo en lo que llevas leído». Sugerencias por tipo de libro y solo de capítulos habilitados. Micrófono solo al pulsar, máx. 30 s, transcripción revisable, texto siempre disponible si falla; lectura en voz con la síntesis del dispositivo; el audio no se guarda.

**Escuchar el capítulo (🎧 en el lector).** Lee en voz alta el capítulo con la voz del dispositivo (Web Speech API; FreeAI no tiene voz), desde la página actual: resalta el pasaje que suena, pasa de página sola y al terminar abre «Fin del capítulo». Escuchar una página la marca como leída. Pausa, seguir, detener, velocidad (0,8× a 1,5×) y elección de voz del idioma del texto (original o traducción), indicando si es «del dispositivo» o «en línea». Mantiene la pantalla encendida mientras suena (Wake Lock, si el navegador lo admite).

**Actividad (§2.5).** Tras un capítulo leído; hasta 3 preguntas fundamentadas, una a la vez, acierto/error, explicación y «Ver pasaje»; respuestas persistidas, reabrir no consume, «Saltar actividad», sin pantalla vacía.

**Importación y aislamiento (§3).** Límites configurables de bytes, descompresión (comprobado antes de extraer), cantidad de archivos y longitud de texto; DRM detectado (cifrado ≠ ofuscación de fuentes); orden de lectura del OPF, NAV o NCX, portada, autor oculto o secciones derivadas cuando faltan; pasajes con ID, capítulo, inicio, fin y ancla estable. Trabajador separado, idempotente, con reintentos y espera exponencial. Eliminación inmediata + purga verificada con reintentos ante fallo de almacenamiento; la lápida no conserva título ni autor.

**Gratis con anuncios de prueba (§4).** Desde el 17-12-2026, por decisión del dueño, la IA (preguntas escritas, traducción, actividades) no tiene límite mensual porque FreeAI no cobra; quedan los límites de libros activos, importaciones y voz, y los topes por minuto por cuenta que protegen la cuenta compartida de FreeAI (`AI_MONTHLY_LIMITS=true` los reactiva). Cupos por servidor, mes calendario UTC, reservas atómicas e idempotentes; cuentan solo importaciones listas, respuestas útiles, voz completada, primera corrección y palabras traducidas útiles. Agotar un cupo solo frena la generación nueva. Banner simulado único en Biblioteca, etiquetado, sin espacio reservado mientras carga y con protección anti-toques al aparecer; nunca en lector, chat, idioma ni actividad; sin opción para desactivarlo (decisión del dueño, 17-12-2026): siempre no personalizado y solo excluido para menores o edad sin indicar; la edad es obligatoria al registrarse y no se puede revertir una vez confirmada; no se envían datos de cuenta ni de contenido. Estados de prueba: `?anuncio=demora | sin-inventario | error | lento`.

**Traducción (§6).** Por capítulo o tramo con estimación previa y cupo; cola en segundo plano; estados preparando/disponible/parcial/error recuperable/no compatible; Original ↔ Traducido conserva el ancla; «Traducción por IA» y «Ver original» por pasaje; glosario privado por libro e idioma; reportar traducción; caché privada por cuenta, huella del libro, idioma y versión; cancelar y reintentar sin doble cupo. Idioma de origen del EPUB, detectado o corregido por el usuario. «Traducir libro completo» queda desactivado (sección 6: solo tras demostrar precisión, costo y tiempo).

**Cliente Android (apps/mobile).** Capacitor 9 que carga la web desde `LV_APP_URL`, paquete `com.nexovax.librovivo`, iconos y pantalla de inicio del logo, Firebase (Google Services 4.6.0, BoM 35.3.0, Analytics por defecto por decisión del dueño), permisos de internet y micrófono. No compilado en este entorno (sin acceso a los repositorios de Google): se compila en Android Studio. Pendiente: texto a voz nativo.

**FreeAI (§8, revisada el 17-12-2026 por decisión del dueño).** La API gratuita solo acepta `auto/coding:free`, así que se permite la ruta automática con `FREEAI_ALLOW_AUTO_ROUTE=true` (el modelo que responde se registra). Libros reales con `AI_REAL_BOOKS_ENABLED=true` y consentimiento informado por cuenta (aviso, 13+ años, revocable en Ajustes, versión del aviso). Sin consentimiento no se envía nada ni se gasta cupo; retirarlo corta también lo que estaba en cola. Tope ≤ 99/min, errores claros, sin respaldo en otros servicios. Validador `pnpm freeai:validar` con modo de ruta automática. Ver [FREEAI-validacion.md](FREEAI-validacion.md).

**Android y Play (§7).** AdMob nativo integrado (banner adaptable anclado abajo solo en la Biblioteca, no personalizado, consentimiento UMP y opciones de privacidad, `/app-ads.txt`); modos `ADS_MODE=test|live`. Pasos para anuncios reales en [apps/mobile/ADMOB.md](../apps/mobile/ADMOB.md). Notas de ficha en [PLAY-STORE.md](PLAY-STORE.md).

## Qué se ejecutó

| Verificación | Resultado |
|---|---|
| `pnpm test` (Vitest, Postgres 16 real) | **91/91** pruebas: 31 de unidad (incluye fragmentación para voz, elección de voz, tope de texto de actividades, reintento por tiempo agotado y lectura tolerante del JSON de modelos pequeños), 37 de aceptación, 11 de FreeAI, 3 de consentimiento de IA, 9 de Supabase (SSL, API de datos cerrada con roles anon/authenticated simulados, S3 con servidor simulado, configuración) |
| `tsc` en core, web y trabajador | Sin errores |
| `next build` (producción) | Correcto |
| Recorrido en Chrome, 390×844 ([tests/e2e/recorrido.py](../tests/e2e/recorrido.py)) | Registro → muestras → ficha → lectura de 2 capítulos → traducción → explicar pasaje → pregunta con cita → abstención por spoiler → cita y regreso → actividad → anuncio (carga y sin inventario) → lector sin anuncios. **0 errores de consola** |
| API HTTP con dos sesiones | Recurso ajeno → 404 (detalle, capítulo, portada, conversación, borrado); sin cabecera CSRF → 403; origen ajeno → 403; sin sesión → 401; ruta de voz → transcripción de demo |

Pruebas de aceptación de la especificación cubiertas (archivos en `packages/core/test/`): ficción y manual sin cambiar código; sin portada/índice; inválido sin cobrar cupo; tres categorías con orden y conteos; cambio de categoría sin mover ancla; búsqueda y filtros; reintento sin duplicar; categoría ajena inaccesible; restauración de ubicación; saltos sin marcar páginas; final con huecos; hecho disponible con ancla exacta, inexistente y de capítulo por leer; reactivar filtro tras spoilers; segunda cuenta sin acceso a libro, archivos, pasajes, conversaciones, actividades ni traducciones; eliminación inmediata y purga con fallo transitorio de almacenamiento (doble); gratis sin pago y cupo agotado; reinicio mensual; dos pestañas sobre la última unidad; micrófono/voz no disponible; banner en todos sus estados; traducción EN→ES y PT-BR→ES, dos idiomas en un EPUB, selección incoherente, pausa/reintento sin doble cupo, párrafos faltantes, cifras y glosario, cambio de idioma sin perder posición, dos cuentas aisladas, libro borrado en cola, un error no desbloquea capítulos.

## Qué NO está validado

- **FreeAI real:** el validador no se pudo ejecutar contra freeai.com desde el entorno de desarrollo (sin salida de red); debe correrse en el equipo del dueño con su token. FreeAI no publica términos de servicio: la condición 2 sigue pendiente (bloqueo externo).
- **Transcripción real:** solo existe el doble de demostración (devuelve una pregunta de ejemplo para los libros de muestra). Falta elegir y aprobar un proveedor.
- **Supabase (proyecto vtpxvmbpwmzllwqxctzp):** no está en la cuenta conectada a la sesión de desarrollo; base y Storage se probaron con Postgres local y un S3 simulado. Validación real: `pnpm infra:verificar` con los datos del proyecto ([SUPABASE.md](SUPABASE.md)).
- **Cliente Android, AdMob y consentimiento UMP:** no compilados ni probados. Las capturas de Play siguen siendo maquetas.
- **Revisión bilingüe** de traducciones y **revisión nativa** de los textos pt-BR (la interfaz pt-BR está parcialmente traducida; los mensajes de error del servidor están en español).
- **Accesibilidad:** foco visible, etiquetas, roles y movimiento reducido implementados; falta auditoría con lector de pantalla y medición de contraste completa.
- **EPUB generados:** abren con el importador propio; no se pasaron por EPUBCheck.
- **Rendimiento y carga** (k6 u otra herramienta) y libros muy grandes; sostenibilidad económica de los anuncios.
- Disponibilidad comercial del nombre «Libro Vivo».

## Decisiones y límites conocidos

- Stack de la especificación para un proyecto desde cero: Next.js 15.5 (versión estable de la serie 15) + TypeScript + Postgres + almacenamiento privado compatible con S3 + trabajador separado. Autenticación propia por correo y contraseña (sesiones en Postgres), sin servicios externos.
- La recuperación usa el índice de texto de Postgres más el contexto cercano al punto de lectura; en libros grandes, una pregunta en otro idioma que el del libro depende de ese contexto cercano.
- La paginación es del lado del cliente; un pasaje mayor que la página se desplaza dentro de ella.
- «En lectura» muestra hasta 3 libros como acceso rápido.
- Los archivos originales de diseño de esta carpeta no se modificaron; la sexta imagen («06 Prueba sin tarjeta») debe retirarse del paquete de Play (ver [PLAY-STORE.md](PLAY-STORE.md)).
