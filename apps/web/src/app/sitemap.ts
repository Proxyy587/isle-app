import type { MetadataRoute } from "next";
import { SITE } from "@/lib/config";

export const dynamic = "force-static";

const PAGES: [string, number, MetadataRoute.Sitemap[number]["changeFrequency"]][] = [
  ["/", 1, "weekly"], ["/download/", 0.9, "weekly"], ["/setup/", 0.8, "monthly"], ["/changelog/", 0.7, "weekly"], ["/pricing/", 0.6, "monthly"], ["/privacy/", 0.3, "yearly"], ["/terms/", 0.3, "yearly"], ["/code-signing/", 0.3, "yearly"],
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return PAGES.map(([path, priority, changeFrequency]) => ({ url: `${SITE}${path}`, lastModified: now, changeFrequency, priority }));
}
