# Ficha de Google Play — tareas pendientes (no publicar)

Basado en la sección 7 de la especificación v1.3. Nada se subió a Play Console.

1. **Las imágenes `01…06-*.png` de la raíz son maquetas**, no capturas de un Android compilado. Conservar titulares y composición, pero sustituir la interfaz por capturas del cliente Android real y probado.
2. **Orden:** 01 Biblioteca (mostrar varios grupos por categoría, como la app actual; la maqueta muestra una cuadrícula sin grupos), 02 Traducción, 03 Lector, 04 Conversación, 05 Actividad.
3. **Retirar `06-prueba.png` («Pruébalo primero / Sin tarjeta»)**: el producto ya no tiene período de prueba ni cobro. Si hace falta una sexta imagen, mostrar la app gratuita con el banner real marcado «Publicidad» en la Biblioteca, solo si ya está activo en la versión de lanzamiento.
4. Formatos: teléfono 1080×1920 PNG RGB; ícono 512×512 PNG RGBA ≤ 1024 KB sin redondear (ya cumple `icono-512.png`); gráfico de funciones 1024×500 PNG RGB.
5. **Seguridad de los datos (Firebase Analytics por defecto y AdMob, decisión del dueño 17-12-2026):** declarar que la app recoge el identificador de publicidad y datos del dispositivo, e interacciones con la app, con fines de analítica y publicidad, compartidos con Google. Con Crashlytics (añadido el 18-12-2026), declarar también los registros de fallos y los diagnósticos de la app. Activar «Contiene anuncios». Libros, preguntas, lecturas y traducciones no se envían a Analytics. El proyecto Android está en `apps/mobile` (paquete `com.nexovax.librovivo`).
5b. **Voz (añadida el 18-12-2026, reconocimiento y texto a voz nativos de Android):** la app pide el permiso `RECORD_AUDIO` (lo añade el plugin `@capacitor-community/speech-recognition`), solo al tocar el micrófono. En Seguridad de los datos:
    - **Audio → Grabaciones de voz o sonido: no recogido.** Libro Vivo no graba ni transmite audio: lo procesa el servicio de reconocimiento del sistema (normalmente Google) por su cuenta. El audio no pasa por el código de la app ni por nuestros servidores.
    - **Mensajes / Otro contenido generado por el usuario: recogido**, obligatorio para la función de conversación, no compartido, cifrado en tránsito y con eliminación a petición. Incluye el texto de las preguntas, también las dictadas.
    - La lectura en voz alta usa el TextToSpeech del dispositivo; Libro Vivo no envía el texto a nadie. No declarar nada por ella.
    - Si Play Console pregunta por el uso del micrófono, la justificación es: «Dictar preguntas al libro; solo al pulsar el micrófono, máximo 30 segundos, el audio no se guarda».
    - Si algún día se activa la transcripción en nuestro servidor (`TRANSCRIPTION_PROVIDER`), el audio sí pasaría por nuestros servidores aunque no se guarde: entonces hay que declarar «Grabaciones de voz o sonido» como recogidas y tratadas de forma efímera. Hoy solo existe la demostración para los libros de muestra en el navegador; la app de Android nunca la usa.
6. Texto de ficha: describir el producto como **gratis con anuncios** cuando estén activos; no mostrar precio, suscripción ni checkout. Completar la declaración «Contiene anuncios» y la sección de seguridad de los datos.
7. Localizar ficha y capturas por mercado. La interfaz ya está en español, inglés, francés y portugués (Brasil) desde el 18-12-2026; falta traducir el texto de la ficha y hacer capturas por idioma.
7b. **URL de privacidad y eliminación de cuenta** (declaradas en Play Console; detalles en `docs/PRIVACIDAD-Y-ELIMINACION.md`):
    - Contenido de la app → Política de privacidad: https://web-gamma-mauve-36.vercel.app/privacidad
    - Seguridad de los datos → URL para solicitar que se elimine la cuenta: https://web-gamma-mauve-36.vercel.app/eliminar-cuenta
    - Ambas eligen el idioma del navegador; con `?lang=es|en|fr|pt-BR` se fija uno. Antes de enviar a revisión, falta `PRIVACY_CONTACT_EMAIL` en Vercel (hoy muestran «[correo de privacidad pendiente]»). Si se cambia a un dominio propio, actualizar ambas URL en Play Console.
8. Nombre comercial (decisión del dueño, 18-12-2026): **«Nexovax Libro Vivo»** como título de la ficha de Play y nombre de la app en AdMob. En el teléfono, bajo el ícono, se mantiene «Libro Vivo».

Como referencia visual de la app web actual, `tests/e2e/recorrido.py` genera capturas en `tests/e2e/capturas/` (no sirven como capturas de Play porque no son del cliente Android).
