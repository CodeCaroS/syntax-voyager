/**
 * Structured data for search engines. `<` is escaped so lesson text can never
 * close the script element early.
 */
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\u003c"),
      }}
    />
  );
}
