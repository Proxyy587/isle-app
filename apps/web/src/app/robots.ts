import type { MetadataRoute } from "next";
import { SITE } from "@/lib/config";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  // /app/ is the demo build that the page embeds in frames: it is not a page worth indexing.
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/app/"] }], sitemap: `${SITE}/sitemap.xml`, host: SITE };
}
