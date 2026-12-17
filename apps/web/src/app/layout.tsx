import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LocaleProvider, type Locale } from "@/i18n";
import { currentAccount } from "@/server/http";

export const metadata: Metadata = {
  title: "Libro Vivo",
  description: "Lee, traduce y conversa con tus EPUB, sin perder el pasaje original.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#13233d",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const acc = await currentAccount().catch(() => null);
  const locale: Locale = acc?.ui_locale === "pt-BR" ? "pt-BR" : "es";
  return (
    <html lang={locale}>
      <body>
        <a href="#contenido" className="skip-link">
          Saltar al contenido
        </a>
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
