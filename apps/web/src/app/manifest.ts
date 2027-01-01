import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Isle", short_name: "Isle", description: "A small island in your notch.", start_url: "/", display: "browser",
    background_color: "#fbfcfe", theme_color: "#fbfcfe", icons: [{ src: "/assets/icon.png", sizes: "any", type: "image/png" }],
  };
}
