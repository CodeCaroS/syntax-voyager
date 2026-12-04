import type { MetadataRoute } from "next";
import { articles } from "@/lib/content";
import { siteUrl } from "@/lib/seo";

/** Newest review date across all lessons: the index pages change with them. */
const latestReview = articles
  .map((article) => article.lastReviewed)
  .sort()
  .at(-1);

export default function sitemap(): MetadataRoute.Sitemap {
  const url = (path: string) => new URL(path, siteUrl).href;
  return [
    { url: url("/"), lastModified: latestReview, priority: 1 },
    { url: url("/articles"), lastModified: latestReview, priority: 0.9 },
    { url: url("/mission-control"), priority: 0.6 },
    { url: url("/lab"), priority: 0.6 },
    ...[...articles]
      .sort((a, b) => a.order - b.order)
      .map((article) => ({
        url: url(`/articles/${article.id}`),
        lastModified: article.lastReviewed,
        priority: 0.8,
      })),
  ];
}
