import type { Metadata, Viewport } from "next";
import { Gabarito, Geist, Geist_Mono } from "next/font/google";
import { SiteProvider } from "@/components/Site";
import { SITE } from "@/lib/config";
import "./globals.css";
import "./landing.css";

// Fetched when the site is built and served with it: nothing is asked of Google while somebody reads.
const sans = Geist({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--geist" });
const head = Gabarito({ subsets: ["latin"], weight: ["600"], variable: "--gabarito" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--geist-mono", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Isle: the notch, finally doing something", template: "%s | Isle" },
  applicationName: "Isle",
  keywords: ["Isle", "notch app", "dynamic island for Mac", "Mac notch", "Windows dynamic island", "Linux", "clipboard history", "timer", "AI agent status", "open source", "Tauri"],
  authors: [{ name: "Isle contributors", url: "https://github.com/Proxyy587/isle-app" }],
  creator: "Isle contributors",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  manifest: "/manifest.webmanifest",
  formatDetection: { telephone: false, email: false, address: false },
  description: "Talk to your notch and it does the work: it opens apps, clicks and types for you. It also keeps your day, music, timers, clipboard, files and coding agents in reach. Free and open source for Mac, Windows and Linux.",
  icons: { icon: "/assets/icon.png", apple: "/assets/icon.png" },
  openGraph: { type: "website", siteName: "Isle", url: "/", locale: "en_US", title: "Isle: the notch, finally doing something", description: "Talk to your notch and it does the work. Music, timers, clipboard and your coding agents live there too. Free for Mac, Windows and Linux.", images: [{ url: "/assets/og.png", width: 1200, height: 630, alt: "Isle, a black island at the top of the screen." }] },
  twitter: { card: "summary_large_image", title: "Isle: the notch, finally doing something", description: "A quiet control surface in the notch. Free and open source for Mac, Windows and Linux.", images: ["/assets/og.png"] },
};
export const viewport: Viewport = { themeColor: "#fbfcfe", width: "device-width", initialScale: 1, viewportFit: "cover" };

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE}/#site`, url: SITE, name: "Isle", description: "A quiet control surface in the notch. Free and open source for Mac, Windows and Linux.", inLanguage: "en" },
    { "@type": "SoftwareApplication", "@id": `${SITE}/#app`, name: "Isle", url: SITE, image: `${SITE}/assets/og.png`, applicationCategory: "UtilitiesApplication", operatingSystem: "macOS, Windows, Linux", license: "https://opensource.org/license/mit", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, downloadUrl: `${SITE}/download/`, codeRepository: "https://github.com/Proxyy587/isle-app" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${head.variable} ${mono.variable}`}>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
        <SiteProvider>{children}</SiteProvider></body>
    </html>
  );
}
