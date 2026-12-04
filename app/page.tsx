import type { Metadata } from "next";
import JsonLd from "@/components/JsonLd";
import { absoluteUrl, pageMetadata, siteName } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: siteName,
  description:
    "Explore a galaxy of 50 connected programming lessons, then prove each concept in a step-by-step pseudocode simulator.",
  path: "/",
});

// The galaxy itself is rendered by VoyageShell in the root layout.
export default function Home() {
  return (
    <JsonLd
      data={{
        "@type": "WebSite",
        name: siteName,
        url: absoluteUrl("/"),
        description:
          "Learn programming as a map: 50 connected lessons and a step-by-step pseudocode simulator.",
        inLanguage: "en",
        image: absoluteUrl("/og.jpg"),
      }}
    />
  );
}
