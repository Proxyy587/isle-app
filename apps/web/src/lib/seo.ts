import type { Metadata } from "next";

/** Raise this when the share pictures change: apps remember a picture by its address, and only a new address makes them fetch it again. */
const SHARE = 3;
/** What a page says about itself to search engines and in a shared link. Next does not add the site's picture to a page that has an `openGraph` of its own, so every page goes through here. */
export function about({ title, text, path, pic = "home", alt = "A small black island with a palm tree looks up at the Isle app playing music in the notch, with the words: a small island in your notch. Free, for Mac, Windows and Linux" }: { title: string; text: string; path: string; /** public/assets/share/<pic>.png, drawn by scripts/share.mjs */ pic?: string; alt?: string }): Metadata {
  const images = [{ url: `/assets/share/${pic}.png?v=${SHARE}`, width: 1200, height: 630, alt, type: "image/png" }];
  return { title: { absolute: title }, description: text, alternates: { canonical: path }, openGraph: { type: "website", siteName: "Isle", locale: "en_US", url: path, title, description: text, images }, twitter: { card: "summary_large_image", title, description: text, images } };
}
