import type { MetadataRoute } from "next";
import { siteName } from "@/lib/seo";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteName,
    short_name: siteName,
    description:
      "Learn programming as a map: 50 connected lessons and a step-by-step pseudocode simulator.",
    start_url: "/",
    display: "standalone",
    background_color: "#050909",
    theme_color: "#050909",
    lang: "en",
    categories: ["education"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
