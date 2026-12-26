import type { Metadata } from "next";
import Link from "next/link";
import JsonLd from "@/components/JsonLd";
import ViewNavigation from "@/components/ViewNavigation";
import { articles } from "@/lib/content";
import { absoluteUrl, pageMetadata, siteName } from "@/lib/seo";
import { galaxies, galaxyForOrder } from "@/lib/voyage";

const description =
  "All 50 Syntax Voyager programming lessons in five sectors, from values and loops to testing, security, and distributed systems.";

export const metadata: Metadata = {
  title: "All programming lessons",
  ...pageMetadata({
    title: "All programming lessons · Syntax Voyager",
    description,
    path: "/articles",
  }),
};

const ordered = [...articles].sort((a, b) => a.order - b.order);
const sectors = galaxies.map((galaxy) => ({
  ...galaxy,
  lessons: ordered.filter((article) => galaxyForOrder(article.order).id === galaxy.id),
}));

export default function LessonIndexPage() {
  return (
    <main className="article-page lesson-index-page" id="main-content">
      <JsonLd
        data={{
          "@type": "CollectionPage",
          name: "All programming lessons",
          description,
          url: absoluteUrl("/articles"),
          inLanguage: "en",
          isPartOf: { "@type": "WebSite", name: siteName, url: absoluteUrl("/") },
          mainEntity: {
            "@type": "ItemList",
            numberOfItems: ordered.length,
            itemListElement: ordered.map((article, index) => ({
              "@type": "ListItem",
              position: index + 1,
              url: absoluteUrl(`/articles/${article.id}`),
              name: article.title,
            })),
          },
        }}
      />
      <header className="topbar article-topbar">
        <Link className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            SV
          </span>
          <span>
            <strong>Syntax Voyager</strong>
            <small>Connected software knowledge</small>
          </span>
        </Link>
        <ViewNavigation current="read" readHref="/articles" />
      </header>

      <div className="lesson-index">
        <header className="lesson-index-header">
          <p className="eyebrow">Lesson index · {ordered.length} nodes</p>
          <h1>All programming lessons</h1>
          <p className="article-summary">
            Every lesson on the map, grouped by sector. Each one has worked
            pseudocode examples, exercises, and links to the concepts it builds
            on.
          </p>
        </header>

        {sectors.map((sector) => (
          <section
            className="lesson-index-sector"
            key={sector.id}
            aria-labelledby={`sector-${sector.id}`}
          >
            <h2 id={`sector-${sector.id}`}>
              <span>{sector.callSign}</span> {sector.title}
            </h2>
            <p>{sector.summary}</p>
            <ol>
              {sector.lessons.map((article) => (
                <li key={article.id}>
                  {/* Every lesson is on this page: prefetching them all
                      would load about a megabyte nobody asked for. */}
                  <Link href={`/articles/${article.id}`} prefetch={false}>
                    <span className="lesson-index-order" aria-hidden="true">
                      {article.order.toString().padStart(2, "0")}
                    </span>
                    <strong>{article.title}</strong>
                    <small>
                      {article.level} · {article.summary}
                    </small>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </main>
  );
}
