import type { Metadata } from "next";
import { pageMetadata, siteName } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: siteName,
  description:
    "Explore a galaxy of 50 connected programming lessons, then prove each concept in a step-by-step pseudocode simulator.",
  path: "/",
});

// The galaxy itself is rendered by VoyageShell in the root layout.
export default function Home() {
  return null;
}
