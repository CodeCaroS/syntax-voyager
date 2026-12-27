import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import HeadingScrollSpy from "@/components/HeadingScrollSpy";
import JsonLd from "@/components/JsonLd";
import LanguageBridge from "@/components/LanguageBridge";
import LessonFlightRecorder from "@/components/LessonFlightRecorder";
import LessonViewNavigation from "@/components/LessonViewNavigation";
import {
  articles,
  getArticle,
  getArticleHeadings,
  getArticleTitle,
  getRelatedArticles,
  headingId,
  readingMinutes,
} from "@/lib/content";
import { canTranslate } from "@/lib/language-bridge";
import { absoluteUrl, pageMetadata, siteName } from "@/lib/seo";
import { galaxyForOrder } from "@/lib/voyage";

export const dynamicParams = false;

export function generateStaticParams() {
  return articles.map((article) => ({ id: article.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const article = getArticle(id);
  // Throwing here (not only in the page) lets the server answer with a real
  // 404 status before any HTML has been streamed.
  if (!article) notFound();
  return {
    title: article.title,
    ...pageMetadata({
      title: `${article.title} · Syntax Voyager`,
      description: article.summary,
      path: `/articles/${article.id}`,
      type: "article",
      modifiedTime: article.lastReviewed,
    }),
  };
}

// Mission context (?mission=, ?step=) is read in the browser, so every lesson
// renders once at build time and is served from cache.
export default async function ArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const article = getArticle(id);
  if (!article) notFound();

  const related = getRelatedArticles(article);
  const systemArticles = articles.filter(
    (candidate) => candidate.system === article.system,
  );
  const currentIndex = systemArticles.findIndex(
    (candidate) => candidate.id === article.id,
  );
  const previous = systemArticles[currentIndex - 1];
  const next = systemArticles[currentIndex + 1];
  const headings = getArticleHeadings(article.body);
  const galaxy = galaxyForOrder(article.order);

  return (
    <main className="article-page" id="main-content">
      <JsonLd
        data={{
          "@graph": [
            {
              "@type": "LearningResource",
              "@id": absoluteUrl(`/articles/${article.id}#lesson`),
              name: article.title,
              headline: article.title,
              description: article.summary,
              url: absoluteUrl(`/articles/${article.id}`),
              inLanguage: "en",
              learningResourceType: "Lesson",
              educationalLevel: article.level,
              teaches: article.learningGoal,
              timeRequired: `PT${readingMinutes(article.body)}M`,
              dateModified: article.lastReviewed,
              isAccessibleForFree: true,
              image: absoluteUrl("/og.jpg"),
              isPartOf: { "@type": "WebSite", name: siteName, url: absoluteUrl("/") },
              ...(article.prerequisites.length
                ? {
                    competencyRequired: article.prerequisites.map((id) => ({
                      "@type": "LearningResource",
                      name: getArticleTitle(id),
                      url: absoluteUrl(`/articles/${id}`),
                    })),
                  }
                : {}),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: siteName, item: absoluteUrl("/") },
                { "@type": "ListItem", position: 2, name: "Lessons", item: absoluteUrl("/articles") },
                { "@type": "ListItem", position: 3, name: article.title },
              ],
            },
          ],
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
        <LessonViewNavigation articleId={article.id} />
      </header>

      <div className="article-layout">
        <aside className="article-rail">
          <Link className="back-link" href="/#explore">
            ← All coordinates
          </Link>
          <Link className="back-link lesson-index-link" href="/articles">
            All 50 lessons
          </Link>
          <div className="rail-index">
            <span>Node</span>
            <strong>{article.order.toString().padStart(2, "0")}</strong>
          </div>
          <div className="rail-route">
            <p className="eyebrow">Prerequisites</p>
            {article.prerequisites.length === 0 ? (
              <span className="entry-label">Entry point</span>
            ) : (
              article.prerequisites.map((prerequisite) => (
                <Link
                  href={`/articles/${prerequisite}`}
                  key={prerequisite}
                >
                  {getArticleTitle(prerequisite)}
                </Link>
              ))
            )}
          </div>
          <HeadingScrollSpy headings={headings} />
        </aside>

        <article className="article">
          <header className="article-header">
            <p className="eyebrow">
              {galaxy.title} · Node{" "}
              {article.order.toString().padStart(2, "0")}
            </p>
            <h1>{article.title}</h1>
            <p className="article-summary">{article.summary}</p>
            <div className="article-meta">
              <span>{article.level}</span>
              <span>{readingMinutes(article.body)} min read</span>
              <span>Reviewed {article.lastReviewed}</span>
              {article.status === "draft" ? (
                <span className="article-status">
                  Draft · sources pending review
                </span>
              ) : null}
            </div>
            <div className="learning-goal">
              <span>Lesson objective</span>
              <p>{article.learningGoal}</p>
            </div>
            <LessonFlightRecorder
              articleId={article.id}
              order={article.order}
              routeArticles={articles.map(({ id: routeId, title, order }) => ({
                id: routeId,
                title,
                order,
              }))}
            />
          </header>

          <div className="article-content">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              // Content is first-party, but sanitize anyway so a stray
              // <script> or on* handler in Markdown can never reach the DOM.
              rehypePlugins={[rehypeRaw, rehypeSanitize]}
              components={{
                h2: ({ children }) => (
                  <h2 id={headingId(String(children))}>{children}</h2>
                ),
                pre: ({ children, node, ...props }) => {
                  // Long lines scroll sideways, so the keyboard has to reach
                  // them. A translated example scrolls inside the bridge.
                  const code = node?.children[0];
                  const text =
                    code?.type === "element" && code.children[0]?.type === "text"
                      ? code.children[0].value
                      : "";
                  return canTranslate(text.replace(/\n$/, "")) ? (
                    <pre {...props}>{children}</pre>
                  ) : (
                    <pre {...props} role="group" aria-label="Code example" tabIndex={0}>
                      {children}
                    </pre>
                  );
                },
                code: ({ className, children, ...props }) => {
                  const source = String(children).replace(/\n$/, "");
                  return className?.includes("language-text") &&
                    canTranslate(source) ? (
                    <LanguageBridge source={source} />
                  ) : (
                    <code className={className} {...props}>
                      {children}
                    </code>
                  );
                },
              }}
            >
              {article.body}
            </ReactMarkdown>
          </div>

          <nav className="article-pagination" aria-label="Article navigation">
            {previous ? (
              <Link href={`/articles/${previous.id}`}>
                <span>Previous coordinate</span>
                <strong>← {previous.title}</strong>
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link href={`/articles/${next.id}`}>
                <span>Next coordinate</span>
                <strong>{next.title} →</strong>
              </Link>
            ) : (
              <Link href="/#explore">
                <span>Route complete</span>
                <strong>Return to star map →</strong>
              </Link>
            )}
          </nav>

          {related.length > 0 && (
            <section className="related-section" aria-labelledby="related-title">
              <p className="eyebrow">Connected nodes</p>
              <h2 id="related-title">Continue exploring</h2>
              <div className="related-grid">
                {related.slice(0, 4).map((candidate) => (
                  <Link href={`/articles/${candidate.id}`} key={candidate.id}>
                    <span>{candidate.order.toString().padStart(2, "0")}</span>
                    <strong>{candidate.title}</strong>
                    <small>{candidate.summary}</small>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </article>
      </div>
    </main>
  );
}
