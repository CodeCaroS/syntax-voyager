import type { Metadata, Viewport } from "next";
import VoyageShell from "@/components/VoyageShell";
import { articles, getArticleTitle } from "@/lib/content";
import { pageMetadata, siteName, siteUrl } from "@/lib/seo";
import { galaxyForOrder } from "@/lib/voyage";
import "@/styles/globals.css";
import "@/styles/spacecraft.css";

const description =
  "An accessible space-themed learning system for connected programming knowledge, created with generative AI assistance.";

const searchArticles = articles.map(
  ({
    id,
    title,
    summary,
    order,
    level,
    system,
    prerequisites,
    relations,
  }) => ({
    id,
    title,
    summary,
    order,
    level,
    system,
    prerequisites,
    relations,
    galaxy: galaxyForOrder(order).title,
    tags: Array.from(
      new Set([
        ...title.split(/\s+(?:and|&)\s+/i),
        system.replaceAll("-", " "),
        ...prerequisites.map(getArticleTitle),
        ...relations.map((relation) => getArticleTitle(relation.target)),
      ]),
    ).slice(0, 8),
  }),
);

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: "Syntax Voyager | Connected software knowledge",
    template: "%s · Syntax Voyager",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  ...pageMetadata({ title: siteName, description, path: "/", canonical: false }),
};

export const viewport: Viewport = {
  themeColor: "#050909",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <VoyageShell articles={searchArticles}>{children}</VoyageShell>
      </body>
    </html>
  );
}
