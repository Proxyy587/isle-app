import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Isle", short_name: "Isle", description: "A small island in your notch.", start_url: "/", display: "browser",
    background_color: "#ffffff", theme_color: "#ffffff", icons: [192, 384].map((n) => ({ src: `/assets/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png" })),
  };
}
