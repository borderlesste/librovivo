import type { Metadata } from "next";
import Link from "next/link";
import { getConfig } from "@libro-vivo/core";
import { LegalHeader } from "@/components/LegalHeader";
import { DeleteAccountForm } from "@/components/DeleteAccountForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Eliminar tu cuenta · Nexovax Libro Vivo",
  description: "Cómo eliminar tu cuenta de Nexovax Libro Vivo y todos tus datos, con o sin la app instalada.",
};

/**
 * Página pública para pedir la eliminación de la cuenta sin la app (requisito de Google Play:
 * la URL se declara en Play Console, en «Seguridad de los datos → Eliminación de datos»).
 */
export default function DeleteAccountPage() {
  const contact = getConfig().PRIVACY_CONTACT_EMAIL.trim();
  return (
    <>
      <LegalHeader />
      <main id="contenido" className="page narrow legal stack">
        <h1>Eliminar tu cuenta de Nexovax Libro Vivo</h1>
        <p>
          Puedes eliminar tu cuenta de <strong>Nexovax Libro Vivo</strong> (de Nexovax LLC) desde la app, en <em>Ajustes → Eliminar cuenta</em>, o aquí mismo con tu correo y
          contraseña, aunque ya no tengas la app instalada.
        </p>
        <section className="card stack" aria-labelledby="borra-title">
          <h2 id="borra-title" style={{ marginTop: 0 }}>
            Qué se borra
          </h2>
          <ul style={{ margin: 0 }}>
            <li>Tu cuenta: correo, contraseña, edad indicada y consentimientos.</li>
            <li>Tus libros y portadas, el texto extraído, el progreso y la posición de lectura.</li>
            <li>Las conversaciones, actividades, traducciones, glosarios y categorías propias.</li>
          </ul>
          <p style={{ margin: 0 }}>
            La cuenta se cierra al momento y los datos se borran en segundo plano, normalmente en minutos. Las copias de seguridad de los proveedores pueden conservarlos hasta 30
            días. Solo se conservan métricas agregadas sin datos personales y, de los reportes que hayas enviado sobre la IA, el motivo y la fecha, sin tu cuenta ni el contenido.
            No se puede deshacer.
          </p>
        </section>
        <DeleteAccountForm />
        <p className="small muted">
          ¿No recuerdas la contraseña?{" "}
          {contact ? (
            <>
              Escríbenos a <a href={`mailto:${contact}?subject=Eliminar%20mi%20cuenta%20de%20Libro%20Vivo`}>{contact}</a> desde el correo de tu cuenta y la eliminaremos en un plazo
              máximo de 30 días.
            </>
          ) : (
            <>Escríbenos al correo de privacidad indicado en la política de privacidad, desde el correo de tu cuenta.</>
          )}{" "}
          Más detalles en la <Link href="/privacidad">política de privacidad</Link>.
        </p>
      </main>
    </>
  );
}
