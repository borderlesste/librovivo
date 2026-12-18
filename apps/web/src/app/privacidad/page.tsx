import type { Metadata } from "next";
import Link from "next/link";
import { getConfig } from "@libro-vivo/core";
import { LegalHeader } from "@/components/LegalHeader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Política de privacidad · Nexovax Libro Vivo",
  description: "Qué datos trata Nexovax Libro Vivo, para qué, con quién se comparten y cómo eliminar tu cuenta.",
};

function formatPolicyDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat("es", { dateStyle: "long", timeZone: "UTC" }).format(d);
}

/**
 * Política de privacidad pública (requisito de Google Play). Debe verse sin iniciar sesión, en una URL estable
 * que se declara en Play Console. Si cambia lo que trata la app (SDK, proveedores, finalidades), actualiza
 * este texto y PRIVACY_POLICY_DATE.
 */
export default function PrivacyPage() {
  const cfg = getConfig();
  const contact = cfg.PRIVACY_CONTACT_EMAIL.trim();
  const contactLink = contact ? <a href={`mailto:${contact}`}>{contact}</a> : <strong>[correo de privacidad pendiente]</strong>;

  return (
    <>
      <LegalHeader />
      <main id="contenido" className="page legal">
        <h1>Política de privacidad de Nexovax Libro Vivo</h1>
        <p className="muted">Vigente desde el {formatPolicyDate(cfg.PRIVACY_POLICY_DATE)}.</p>

        <p>
          Nexovax Libro Vivo («Libro Vivo», «la app») es un servicio gratuito con anuncios para leer, traducir y conversar con libros EPUB propios, disponible en la web y como
          app de Android. Lo ofrece <strong>Nexovax LLC</strong> («nosotros»), responsable del tratamiento de tus datos. Esta política explica qué datos tratamos, para qué, con
          quién los compartimos, cuánto tiempo los guardamos y cómo ejercer tus derechos, incluido eliminar tu cuenta. Para cualquier consulta de privacidad, escríbenos a{" "}
          {contactLink}.
        </p>

        <h2>1. Resumen</h2>
        <ul>
          <li>Tus libros, tu lectura, tus preguntas y tus traducciones son privados: no se venden, no se usan para anuncios y no se comparten con otros usuarios.</li>
          <li>
            Solo si das tu consentimiento en la app, enviamos los fragmentos necesarios de tus libros a <strong>FreeAI</strong> para responder preguntas, traducir y crear
            actividades.
          </li>
          <li>
            La app de Android muestra un anuncio no personalizado de <strong>Google AdMob</strong> y usa <strong>Google Analytics para Firebase</strong> y{" "}
            <strong>Firebase Crashlytics</strong>, que recogen datos técnicos del dispositivo, nunca el contenido de tus libros.
          </li>
          <li>
            Las preguntas por voz en Android usan el <strong>reconocimiento de voz del sistema Android</strong> (normalmente de Google, que puede procesar el audio en sus
            servidores); Libro Vivo recibe solo el texto y no graba ni guarda audio. La lectura en voz alta usa la voz del propio dispositivo.
          </li>
          <li>
            Puedes eliminar tu cuenta y todos tus datos desde <em>Ajustes → Eliminar cuenta</em> o en <Link href="/eliminar-cuenta">la página de eliminación de cuenta</Link>.
          </li>
        </ul>

        <h2>2. Datos que tratamos</h2>
        <h3>Datos que nos das</h3>
        <ul>
          <li>
            <strong>Cuenta:</strong> correo electrónico y contraseña (guardamos solo un resumen cifrado, nunca la contraseña), tu respuesta a la pregunta de edad («18 años o más» o
            «menos de 18») e idioma de la interfaz.
          </li>
          <li>
            <strong>Libros:</strong> los archivos EPUB que importas, su portada, metadatos (título, autor, temas), el texto extraído para leerlo y buscar en él, y las categorías
            que creas.
          </li>
          <li>
            <strong>Uso del libro:</strong> progreso y posición de lectura, preguntas y respuestas de la conversación, actividades y respuestas, traducciones, glosarios y los
            reportes que envías sobre traducciones o respuestas de la IA (con una copia de lo reportado para revisarlo).
          </li>
          <li>
            <strong>Preguntas por voz:</strong> el texto de la pregunta que dictas, después de que lo revisas y lo envías, y la marca de que se hizo por voz (para el cupo
            mensual). En la app de Android no recibimos el audio. Si en el navegador grabas una pregunta para transcribirla en nuestro servidor, el audio se procesa en memoria
            y se descarta enseguida: no se guarda.
          </li>
          <li>
            <strong>Consentimientos:</strong> si aceptaste el aviso de IA, cuándo, qué versión y tu confirmación de tener al menos 13 años.
          </li>
        </ul>
        <h3>Datos que se recogen automáticamente</h3>
        <ul>
          <li>
            <strong>Servidor:</strong> dirección IP, fecha y hora, y datos técnicos de cada solicitud, en los registros de nuestro proveedor de alojamiento, para seguridad y
            para resolver errores. También guardamos métricas agregadas de funcionamiento (por ejemplo, cuántas respuestas falló la IA), que no llevan tu cuenta ni contenido.
          </li>
          <li>
            <strong>App de Android:</strong> identificador de publicidad del dispositivo, identificador de instalación de Firebase, modelo y sistema del dispositivo, idioma,
            país aproximado, interacciones con la app (pantallas y eventos) e informes de fallos. Ver la sección 4.
          </li>
          <li>
            <strong>Cookie de sesión:</strong> una cookie necesaria para mantener tu sesión iniciada. No usamos cookies de publicidad en la web.
          </li>
        </ul>
        <p>
          No pedimos tu nombre, teléfono, ubicación precisa, contactos ni datos de pago. Libro Vivo no tiene compras ni suscripciones.
        </p>

        <h2>3. Para qué usamos los datos</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Finalidad</th>
              <th scope="col">Datos</th>
              <th scope="col">Base</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Prestar el servicio: cuenta, biblioteca, lector, progreso, búsqueda, conversación, traducción y actividades</td>
              <td>Cuenta, libros y uso del libro</td>
              <td>Ejecución del servicio que pides</td>
            </tr>
            <tr>
              <td>Funciones de IA con tus propios libros (FreeAI)</td>
              <td>Fragmentos del libro, tu pregunta e historial reciente de la conversación</td>
              <td>Tu consentimiento, que puedes retirar en Ajustes</td>
            </tr>
            <tr>
              <td>Mostrar el anuncio que financia el servicio gratuito</td>
              <td>Identificador de publicidad, IP y datos del dispositivo (los trata Google AdMob)</td>
              <td>Interés legítimo en financiar un servicio gratuito; consentimiento donde la ley lo exige</td>
            </tr>
            <tr>
              <td>Medir el uso de la app y corregir fallos</td>
              <td>Datos técnicos y de uso de Analytics e informes de Crashlytics</td>
              <td>Interés legítimo en mantener la app estable; consentimiento donde la ley lo exige</td>
            </tr>
            <tr>
              <td>Seguridad, prevención de abusos y cumplimiento legal; revisar reportes sobre la IA</td>
              <td>Registros del servidor, reportes</td>
              <td>Interés legítimo y obligaciones legales</td>
            </tr>
          </tbody>
        </table>
        <p>
          <strong>Nunca</strong> usamos tus libros, preguntas, respuestas, traducciones ni tu actividad de lectura para anuncios, ni los enviamos a Analytics, Crashlytics ni AdMob.
          No vendemos datos personales.
        </p>

        <h2>4. Con quién compartimos datos</h2>
        <p>Solo con proveedores que necesitamos para que el servicio funcione, cada uno con su propia política:</p>
        <table>
          <thead>
            <tr>
              <th scope="col">Proveedor</th>
              <th scope="col">Qué recibe y para qué</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>FreeAI</strong> (freeai.com)
              </td>
              <td>
                Solo con tu consentimiento: los fragmentos necesarios de tu libro y tu pregunta, para generar respuestas, traducciones y actividades. No recibe tu correo, tu nombre
                ni el archivo completo. FreeAI elige automáticamente el modelo que responde y puede cambiarlo; según su política, algunos proveedores de modelos pueden usar ese
                contenido para entrenar. Si no das el consentimiento, nada de tus libros sale hacia FreeAI.{" "}
                <a href="https://www.freeai.com/privacy" rel="noopener noreferrer">
                  Política de FreeAI
                </a>
                .
              </td>
            </tr>
            <tr>
              <td>
                <strong>Google AdMob</strong> (Google LLC)
              </td>
              <td>
                En la app de Android: identificador de publicidad, IP y datos del dispositivo para mostrar y medir un anuncio de banner en la Biblioteca. El anuncio es siempre
                no personalizado; si indicaste que tienes menos de 18 años no se piden anuncios. Donde la ley lo exige (por ejemplo, en el Espacio Económico Europeo y el Reino
                Unido), te pedimos el consentimiento con el formulario de Google y puedes cambiarlo en <em>Ajustes → Opciones de privacidad de anuncios</em>.{" "}
                <a href="https://policies.google.com/technologies/partner-sites" rel="noopener noreferrer">
                  Cómo usa Google los datos
                </a>
                .
              </td>
            </tr>
            <tr>
              <td>
                <strong>Google Analytics para Firebase</strong> (Google LLC)
              </td>
              <td>
                En la app de Android: identificador de instalación, identificador de publicidad, datos del dispositivo e interacciones con la app, para estadísticas de uso.
                Nunca recibe el contenido de tus libros, preguntas ni lecturas.
              </td>
            </tr>
            <tr>
              <td>
                <strong>Firebase Crashlytics</strong> (Google LLC)
              </td>
              <td>
                En la app de Android: informes de fallos con el estado técnico de la app (traza del error, modelo y sistema del dispositivo, memoria, fecha) y un identificador de
                instalación, para detectar y corregir errores. No incluye tus libros, tus preguntas ni tu correo.{" "}
                <a href="https://firebase.google.com/support/privacy" rel="noopener noreferrer">
                  Privacidad en Firebase
                </a>
                .
              </td>
            </tr>
            <tr>
              <td>
                <strong>Reconocimiento de voz de Android</strong>
              </td>
              <td>
                Cuando dictas una pregunta en la app de Android, el audio lo procesa el servicio de reconocimiento de voz de tu dispositivo (normalmente de Google), que puede
                enviarlo a sus servidores según su propia política. Libro Vivo recibe solo el texto reconocido; el audio no llega a nuestros servidores y no guardamos grabaciones.
                Solo se usa cuando tocas el micrófono y das el permiso del micrófono, como máximo 30 segundos por pregunta, y puedes retirar ese permiso en los ajustes de
                Android.{" "}
                <a href="https://policies.google.com/privacy" rel="noopener noreferrer">
                  Política de privacidad de Google
                </a>
                .
              </td>
            </tr>
            <tr>
              <td>
                <strong>Voz para leer en voz alta</strong>
              </td>
              <td>
                «Escuchar» usa el motor de texto a voz de tu dispositivo (en Android, el de los ajustes del sistema; en el navegador, sus voces). Las voces «del dispositivo» no
                envían nada. Si eliges una voz que requiere conexión, el texto que se lee se envía a quien presta esa voz (normalmente Google) para pronunciarlo. No se imita la
                voz de ninguna persona.
              </td>
            </tr>
            <tr>
              <td>
                <strong>Supabase</strong>
              </td>
              <td>Alojamiento de la base de datos y del almacenamiento privado de archivos (tu cuenta, tus libros y todo lo que generas en la app).</td>
            </tr>
            <tr>
              <td>
                <strong>Vercel</strong>
              </td>
              <td>Alojamiento de la web y del servidor de la app; trata la IP y datos técnicos de cada solicitud.</td>
            </tr>
          </tbody>
        </table>
        <p>
          También podemos revelar datos si la ley nos obliga, para proteger derechos y la seguridad de los usuarios, o a un sucesor si Nexovax LLC se fusiona o transfiere el
          servicio, que deberá respetar esta política. Algunos proveedores tratan datos fuera de tu país, incluido Estados Unidos, con las garantías que exige la ley aplicable.
        </p>

        <h2>5. Cuánto tiempo guardamos los datos</h2>
        <ul>
          <li>Tu cuenta y tus libros se guardan mientras tengas la cuenta.</li>
          <li>
            Al <strong>eliminar un libro</strong>, deja de verse al momento y su archivo, texto, conversaciones, actividades y traducciones se borran en segundo plano, normalmente
            en minutos.
          </li>
          <li>
            Al <strong>eliminar la cuenta</strong>, se cierra al momento y se borran todos sus datos y archivos, normalmente en minutos. Las copias de seguridad de nuestros
            proveedores pueden conservar datos hasta 30 días antes de sobrescribirse.
          </li>
          <li>
            Los reportes sobre la IA conservan una copia de lo reportado hasta que eliminas el libro o la cuenta; después queda solo el motivo y la fecha, sin datos personales.
          </li>
          <li>Las métricas agregadas no contienen datos personales. Los datos de Analytics, Crashlytics y AdMob se conservan según los plazos de Google.</li>
        </ul>

        <h2>6. Eliminar tu cuenta y tus datos</h2>
        <p>
          Desde la app: <em>Ajustes → Eliminar cuenta</em>, con tu contraseña. Sin la app: en <Link href="/eliminar-cuenta">la página de eliminación de cuenta</Link>, con tu correo y
          contraseña. Si no recuerdas la contraseña, escríbenos a {contactLink} desde el correo de la cuenta. Se borran tu cuenta, tus libros, el progreso, las conversaciones,
          las actividades, las traducciones, los glosarios, las categorías y los consentimientos. Para borrar los datos de Analytics asociados a tu dispositivo, puedes además
          restablecer el identificador de publicidad en los ajustes de Android.
        </p>

        <h2>7. Tus derechos</h2>
        <p>
          Según dónde vivas, puedes pedir acceso a tus datos, rectificarlos, borrarlos, recibirlos en un formato portable, oponerte o limitar su tratamiento y retirar tu
          consentimiento en cualquier momento (sin afectar lo hecho antes). Escríbenos a {contactLink}; responderemos en un plazo máximo de 30 días. También puedes reclamar ante
          la autoridad de protección de datos de tu país.
        </p>

        <h2>8. Menores</h2>
        <p>
          Libro Vivo no está dirigido a menores de 13 años y no recogemos a sabiendas datos de ellos. Las funciones de IA con libros propios exigen confirmar tener al menos 13
          años. Si indicas que tienes menos de 18 años no se piden anuncios. Si crees que un menor de 13 años nos dio datos, escríbenos y los borraremos.
        </p>

        <h2>9. Seguridad</h2>
        <p>
          Usamos conexiones cifradas (HTTPS), contraseñas guardadas con un algoritmo de resumen robusto (scrypt), almacenamiento privado de archivos y controles en el servidor que
          impiden que una cuenta acceda a datos de otra. Ningún sistema es infalible; si detectamos una brecha que te afecte, te avisaremos según exija la ley.
        </p>

        <h2>10. Cambios en esta política</h2>
        <p>
          Si cambiamos esta política, publicaremos la nueva versión aquí con su fecha. Si el cambio afecta a cómo se usan tus libros con la IA, volveremos a pedirte el
          consentimiento en la app.
        </p>

        <h2>11. Contacto</h2>
        <p>
          Nexovax LLC · Privacidad de Nexovax Libro Vivo · {contactLink}
        </p>
      </main>
    </>
  );
}
