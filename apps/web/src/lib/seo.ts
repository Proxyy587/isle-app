import type { Metadata } from "next";

/** What a page says about itself to search engines and in a shared link. Next does not add the site's picture to a page that has an `openGraph` of its own, so every page goes through here. */
export function about({ title, text, path, pic = "og", alt = "Isle: a lighthouse on a small pixel island, with Skipper the puffin beside it" }: { title: string; text: string; path: string; /** public/assets/<pic>.png, drawn by scripts/share.mjs */ pic?: string; alt?: string }): Metadata {
  const images = [{ url: `/assets/${pic}.png`, width: 1200, height: 630, alt, type: "image/png" }];
  return { title: { absolute: title }, description: text, alternates: { canonical: path }, openGraph: { type: "website", siteName: "Isle", locale: "en_US", url: path, title, description: text, images }, twitter: { card: "summary_large_image", title, description: text, images } };
}
