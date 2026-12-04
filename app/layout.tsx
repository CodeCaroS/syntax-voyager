import type { Metadata } from "next";
import VoyageShell from "@/app/components/VoyageShell";
import { articles, getArticleTitle } from "@/lib/content";
import { galaxyForOrder } from "@/lib/voyage";
import "./globals.css";
import "./spacecraft.css";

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
    searchText,
  }) => ({
    id,
    title,
    summary,
    order,
    level,
    system,
    prerequisites,
    relations,
    searchText,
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

// Canonical origin for absolute OG/Twitter URLs. Deriving it from request
// headers let a spoofed Host / X-Forwarded-Host inject foreign links into
// cacheable HTML and forced every route to render dynamically.
const siteUrl = new URL(
  process.env.SITE_URL ?? "https://syntax-voyager.vercel.app",
);

export function generateMetadata(): Metadata {
  const baseUrl = siteUrl;
  const imageUrl = new URL("/og.png", baseUrl).toString();

  return {
    metadataBase: baseUrl,
    title: {
      default: "Syntax Voyager | Connected software knowledge",
      template: "%s · Syntax Voyager",
    },
    description,
    icons: { icon: "/og.png" },
    openGraph: {
      title: "Syntax Voyager",
      description,
      siteName: "Syntax Voyager",
      type: "website",
      images: [
        {
          url: imageUrl,
          width: 1736,
          height: 907,
          alt: "Syntax Voyager: Connected Software Knowledge",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "Syntax Voyager",
      description,
      images: [imageUrl],
    },
  };
}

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
