import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans, Geist_Mono } from "next/font/google";
import { SiteProvider } from "@/components/Site";
import { THEME } from "@/components/Theme";
import { SITE } from "@/lib/config";
import { about } from "@/lib/seo";
import "./globals.css";
import "./landing.css";

// Fetched when the site is built and served with it: nothing is asked of Google while somebody reads.
const sans = Funnel_Sans({ subsets: ["latin"], variable: "--funnel" });
const head = Funnel_Display({ subsets: ["latin"], variable: "--funnel-display" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--geist-mono", preload: false });

export const metadata: Metadata = {
  ...about({ title: "Isle: the notch app for Mac, Windows and Linux", text: "Your music, meetings, timers, files and AI agents, one glance away in the notch. For the rest, just say it. Free, with no account.", path: "/" }),
  metadataBase: new URL(SITE),
  applicationName: "Isle",
  keywords: ["Isle", "notch app", "dynamic island for Mac", "Mac notch", "Dynamic Island for Windows", "Linux", "clipboard history", "timer", "AI agent status", "open source", "Tauri"],
  authors: [{ name: "Isle contributors", url: "https://github.com/Proxyy587/isle-app" }],
  creator: "Isle contributors",
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  manifest: "/manifest.webmanifest",
  formatDetection: { telephone: false, email: false, address: false },
  icons: { icon: [{ url: "/favicon.ico", sizes: "16x16 32x32 48x48" }, { url: "/assets/icon-192.png", sizes: "192x192", type: "image/png" }], apple: { url: "/assets/apple-touch-icon.png", sizes: "180x180" } },
};
export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#0f1117" }], width: "device-width", initialScale: 1, viewportFit: "cover" };

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE}/#site`, url: SITE, name: "Isle", description: "A small island in your notch, for Mac, Windows and Linux.", inLanguage: "en" },
    { "@type": "SoftwareApplication", "@id": `${SITE}/#app`, name: "Isle", url: SITE, image: `${SITE}/assets/share/home.png`, description: "Your music, meetings, timers, files and AI agents, one glance away in the notch. For the rest, just say it. Free, with no account.", featureList: ["Music controls and lyrics", "Meetings and reminders", "Timers and deep work", "Clipboard history", "File shelf", "Status of coding agents", "Voice commands"], applicationCategory: "UtilitiesApplication", operatingSystem: "macOS, Windows, Linux", license: "https://opensource.org/license/mit", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, downloadUrl: `${SITE}/download/`, codeRepository: "https://github.com/Proxyy587/isle-app" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${head.variable} ${mono.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
        <SiteProvider>{children}</SiteProvider></body>
    </html>
  );
}
