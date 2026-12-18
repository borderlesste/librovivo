import Link from "next/link";

/** Cabecera de las páginas públicas (privacidad, eliminar cuenta): se ven sin iniciar sesión. */
export function LegalHeader() {
  return (
    <header className="app-header">
      <Link href="/" className="brand" style={{ whiteSpace: "nowrap" }}>
        <img src="/logo.svg" alt="" width={28} height={28} />
        LIBRO VIVO
      </Link>
      <span className="spacer" />
      <Link href="/privacidad" className="header-link small" style={{ whiteSpace: "nowrap" }}>
        Privacidad
      </Link>
      <Link href="/eliminar-cuenta" className="header-link small" style={{ whiteSpace: "nowrap" }}>
        Eliminar cuenta
      </Link>
    </header>
  );
}
