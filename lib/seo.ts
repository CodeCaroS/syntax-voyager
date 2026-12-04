import type { Metadata } from "next";

/**
 * Canonical origin for absolute URLs. Deriving it from request headers would
 * let a spoofed Host / X-Forwarded-Host inject foreign links into cacheable
 * HTML, so it is fixed per deployment.
 */
export const siteUrl = new URL(
  process.env.SITE_URL ?? "https://syntax-voyager.vercel.app",
);

export const siteName = "Syntax Voyager";

const socialImage = {
  url: "/og.jpg",
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "Syntax Voyager: Connected Software Knowledge",
};

/**
 * Page-specific canonical URL plus Open Graph and Twitter cards. Next merges
 * metadata shallowly, so a page that sets `openGraph` must repeat the image;
 * building every card here keeps link previews complete on every route.
 */
export function pageMetadata({
  title,
  description,
  path,
  canonical = true,
  type = "website",
  modifiedTime,
}: {
  title: string;
  description: string;
  path: string;
  /** Off for the root layout: a canonical there would be inherited by every page. */
  canonical?: boolean;
  /** "article" for lessons; tools and index pages are "website". */
  type?: "website" | "article";
  /** ISO date of the last content review, for article cards. */
  modifiedTime?: string;
}): Metadata {
  return {
    description,
    ...(canonical ? { alternates: { canonical: path } } : {}),
    openGraph: {
      title,
      description,
      url: path,
      siteName,
      locale: "en_US",
      images: [socialImage],
      ...(type === "article"
        ? { type, ...(modifiedTime ? { modifiedTime } : {}) }
        : { type }),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [socialImage.url],
    },
  };
}

/** Absolute URL for structured data, which (unlike metadata) is not resolved against metadataBase. */
export function absoluteUrl(path: string) {
  return new URL(path, siteUrl).href;
}
