export interface PolicyProps {
  /** Enlace mailto al correo de privacidad, o el aviso de «pendiente» si falta PRIVACY_CONTACT_EMAIL. */
  contactLink: React.ReactNode;
  /** Fecha de vigencia ya formateada en el idioma de la página. */
  date: string;
}
