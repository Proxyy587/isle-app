import type { Metadata, Viewport } from "next";
import { SiteProvider } from "@/components/Site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://isle.example"),
  title: "Isle: the notch, finally doing something",
  description: "Isle turns the notch into a quiet control surface for clipboard, timers, AI agents and files from your phone. Free and open source for Mac.",
  icons: { icon: "/assets/icon.png", apple: "/assets/icon.png" },
  openGraph: { type: "website", siteName: "Isle", title: "Isle: the notch, finally doing something", description: "Clipboard, timers, AI agents and files from your phone, in the space at the top of your screen. Free for Mac.", images: [{ url: "/assets/og.png", width: 1200, height: 630, alt: "Isle, a black island at the top of the screen." }] },
  twitter: { card: "summary_large_image", images: ["/assets/og.png"] },
};
export const viewport: Viewport = { themeColor: "#121212", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&family=Instrument+Serif&family=Schibsted+Grotesk:wght@400;500;600&display=swap" />
      </head>
      <body><SiteProvider>{children}</SiteProvider></body>
    </html>
  );
}
