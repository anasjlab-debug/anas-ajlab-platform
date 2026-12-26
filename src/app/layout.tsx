import type { Metadata, Viewport } from "next";
import "@fontsource/amiri/400.css";
import "@fontsource/amiri/700.css";
import "@fontsource/markazi-text/arabic-400.css";
import "@fontsource/markazi-text/arabic-700.css";
import "@fontsource/noto-naskh-arabic/400.css";
import "@fontsource/noto-naskh-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "./globals.css";
import { SITE, siteUrl } from "@/lib/site";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { RegisterSW } from "@/components/RegisterSW";
import { PwaStatus } from "@/components/InstallApp";
import { STARTUP_IMAGES } from "@/lib/pwa";

// Every page depends on the reader's session (header, notifications, comments): never prerender at build time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: SITE.name, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  openGraph: { type: "website", locale: SITE.locale, siteName: SITE.name, title: SITE.name, description: SITE.description },
  twitter: { card: "summary_large_image" },
  manifest: "/manifest.webmanifest",
  alternates: { canonical: "/" },
  appleWebApp: { capable: true, title: "أنس أجلاب", statusBarStyle: "black", startupImage: STARTUP_IMAGES },
  // Older iOS only shows the startup images with the prefixed tag.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = { themeColor: "#080b12", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="site-body min-h-screen flex flex-col">
        <a href="#main" className="skip-link">انتقل إلى المحتوى</a>
        <Header />
        <main id="main" className="flex-1">{children}</main>
        <Footer />
        <RegisterSW />
        <PwaStatus />
      </body>
    </html>
  );
}
