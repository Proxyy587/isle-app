import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Isle", short_name: "Isle", description: "A quiet control surface in the notch.", start_url: "/", display: "browser",
    background_color: "#121212", theme_color: "#121212", icons: [{ src: "/assets/icon.png", sizes: "any", type: "image/png" }],
  };
}
