import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Coordinate not found",
};

export default function NotFound() {
  return (
    <main className="article-page not-found-page" id="main-content">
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
      </header>
      <section className="not-found-panel" aria-labelledby="not-found-title">
        <p className="eyebrow">Error 404</p>
        <h1 id="not-found-title">Coordinate not found</h1>
        <p>
          No lesson exists at this address. It may have been renamed, or the
          link may contain a typo.
        </p>
        <Link className="back-link" href="/">
          ← Return to the knowledge galaxy
        </Link>
      </section>
    </main>
  );
}
