import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "Isle stats", robots: { index: false, follow: false } };

export default function Root({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
