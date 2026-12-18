import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LocaleProvider } from "@/i18n";
import { translate } from "@/i18n/messages";
import { requestLocale } from "@/server/locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  return { title: "Libro Vivo", description: translate(locale, "app.tagline") };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#13233d",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale}>
      <body>
        <a href="#contenido" className="skip-link">
          {translate(locale, "nav.skip")}
        </a>
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
