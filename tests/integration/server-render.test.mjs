import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { after, before } from "node:test";
import test from "node:test";

// Runs the real Nitro production server from `npm run build`, the same
// bundle shape Vercel deploys, and renders routes over HTTP.
let server;
let origin;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

before(async () => {
  const port = await freePort();
  origin = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    [fileURLToPath(new URL("../../.output/server/index.mjs", import.meta.url))],
    {
      env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
      stdio: "ignore",
    },
  );
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      await fetch(origin);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Nitro server did not start");
});

after(() => server?.kill());

function render(path = "/") {
  return fetch(`${origin}${path}`, { headers: { accept: "text/html" } });
}

test("unknown article coordinates answer with a 404 status", async () => {
  const response = await render("/articles/not-a-real-coordinate");
  assert.equal(response.status, 404);
});

test("server-renders the Syntax Voyager knowledge map", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /Syntax Voyager/);
  assert.match(html, /Knowledge navigator/);
  assert.match(html, /Previous node/);
  assert.match(html, /Next node/);
  assert.match(html, /Visit galaxy/);
  assert.match(html, /Choose a coordinate/);
  assert.match(html, /50(?:<!-- -->)? nodes online/);
  assert.match(html, /Node profile/);
  assert.match(
    html,
    /Node profile<\/span><strong>01<!-- --> \/<!-- --> <!-- -->50<\/strong>/,
  );
  assert.match(html, /Connected coordinates/);
  assert.match(html, /aria-label="View navigation"/);
  assert.match(html, /Interactive 3D map of connected software knowledge/);
  assert.match(
    html,
    /aria-label="AI assistance and EU AI Act transparency notice"/,
  );
  assert.match(html, /Generative AI tools assisted with this project/);
  assert.match(html, /running app does not include or invoke an AI model/);
  assert.match(html, /not a claim of conformity, certification, legal advice/);
  assert.match(
    html,
    /<button(?=[^>]*class="galaxy-gate")(?=[^>]*hidden)[^>]*>/,
  );
  // The WebGL gate canvas is lazy-loaded on the client; SSR ships only the
  // CSS singularity fallback so three.js stays out of the initial bundle.
  assert.match(html, /class="galaxy-gate-singularity"/);
  assert.doesNotMatch(html, /class="galaxy-gate-render"/);
  assert.match(html, /class="galaxy-entry"/);
  assert.match(html, /Event horizon crossed/);
  assert.match(html, /Algorithms (?:and|&amp;|&) Pseudocode/);
  assert.match(html, /Functions/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/i);
});

test("server-renders the fiftieth knowledge coordinate", async () => {
  const response = await render("/articles/documentation-and-communication");
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /Documentation and Communication/);
  assert.match(html, /Journey milestone/);
  // The not-found boundary ships inside the RSC payload; only its rendered
  // heading would mean the visitor sees it.
  assert.doesNotMatch(html, /<h1 id="not-found-title">/);
});

test("server-renders a static article coordinate", async () => {
  const response = await render("/articles/values-and-variables");
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /Values and Variables/);
  assert.match(html, /Lesson objective/);
  assert.match(html, /Exercise: Trace the journey/);
  assert.match(html, /Algorithms and Pseudocode/);
  assert.match(html, /aria-label="On this page"/);
  assert.match(html, /href="#variables-give-values-names"/);
  assert.match(html, /id="variables-give-values-names"/);
  assert.match(html, /Translation matrix/);
  assert.match(html, /Show TypeScript/);
  assert.match(html, /Show PHP/);
  assert.match(html, /Confirm mastery/);
  assert.match(
    html,
    /aria-current="page"><span aria-hidden="true">0<!-- -->2<\/span>Read/,
  );
  // The not-found boundary ships inside the RSC payload; only its rendered
  // heading would mean the visitor sees it.
  assert.doesNotMatch(html, /<h1 id="not-found-title">/);
});

test("server-renders an intermediate software engineering lesson", async () => {
  const response = await render("/articles/state-and-persistence");
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /State and Persistence/);
  assert.match(html, /Temporary state/);
  assert.match(html, /Exercise: Trace the saved state/);
  assert.match(html, /Events and Notifications/);
  // The not-found boundary ships inside the RSC payload; only its rendered
  // heading would mean the visitor sees it.
  assert.doesNotMatch(html, /<h1 id="not-found-title">/);
});

test("server-renders mission control with missions, plans, and galaxy progress", async () => {
  const response = await render("/mission-control");
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /Your route through knowledge space/);
  assert.match(html, /Guided missions/);
  assert.match(html, /Learning plans/);
  assert.match(html, /Galaxy progress/);
  assert.match(html, /Next learning step/);
  assert.match(html, /Continue route/);
  assert.match(html, /starmap-underlay/);
  assert.match(html, /Origin sector/);
  assert.match(html, /Reliability commander/);
  assert.match(html, /Restore the docking sequence/);
  assert.match(html, /Coordinate manifest/);
  assert.match(html, /class="related-lesson-cta"/);
  assert.match(html, /Open related lesson/);
  assert.match(html, /Pass the current black-hole gate to reveal coordinates/);
  assert.doesNotMatch(html, /href="\/articles\/state-and-persistence/);
  assert.doesNotMatch(
    html,
    /href="\/articles\/documentation-and-communication"/,
  );
});

test("server-renders the interactive pseudocode simulation deck", async () => {
  const response = await render("/lab?challenge=cargo-function");
  assert.equal(response.status, 200);

  const html = await response.text();
  assert.match(html, /Flight simulator/);
  assert.match(html, /starmap-underlay/);
  assert.match(html, /Cargo function/);
  assert.match(html, /Step instruction/);
  assert.match(html, /Run simulation/);
  assert.match(html, /Check mission/);
  assert.match(html, /State telemetry/);
  assert.match(html, /Execution trace/);
  assert.match(html, /class="related-lesson-cta"/);
  assert.match(html, /Open related lesson/);
});

test("draft lessons are labelled until their sources are reviewed", async () => {
  const response = await render("/articles/loops");
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Draft · sources pending review/);
});

test("metadata is in <head> with page-specific link previews", async () => {
  const html = await (await render("/articles/loops")).text();
  const head = html.slice(0, html.indexOf("</head>"));
  assert.match(head, /<meta name="description" content="Learn how programs repeat/);
  assert.match(head, /<meta property="og:title" content="Loops · Syntax Voyager"/);
  assert.match(
    head,
    /<link rel="canonical" href="https:\/\/syntax-voyager\.vercel\.app\/articles\/loops"/,
  );
});

test("pages without their own canonical do not inherit the home canonical", async () => {
  const html = await (await render("/articles/not-a-real-coordinate")).text();
  assert.doesNotMatch(html, /<link rel="canonical"[^>]*vercel\.app\/"/);
});

test("icons and the link-preview image are small, linked, and served", async () => {
  const html = await (await render("/")).text();
  const head = html.slice(0, html.indexOf("</head>"));
  assert.match(head, /<link rel="icon" href="\/icon.svg" type="image\/svg\+xml"/);
  assert.match(head, /<link rel="apple-touch-icon" href="\/apple-touch-icon.png"/);
  assert.match(head, /<meta property="og:image" content="https:\/\/[^"]+\/og.jpg"/);
  assert.match(head, /<meta property="og:image:width" content="1200"/);

  const budgets = {
    "/icon.svg": 2_000,
    "/favicon-32.png": 5_000,
    "/apple-touch-icon.png": 20_000,
    "/og.jpg": 150_000,
  };
  for (const [path, maxBytes] of Object.entries(budgets)) {
    const response = await render(path);
    assert.equal(response.status, 200, path);
    const size = (await response.arrayBuffer()).byteLength;
    assert.ok(size <= maxBytes, `${path} is ${size} bytes, budget ${maxBytes}`);
  }
});

test("lesson full text stays out of pages and loads as a separate search index", async () => {
  // The layout payload repeats in every page and client navigation, so the
  // ~85 KB of search text must not ride along with it.
  for (const path of ["/", "/articles/loops", "/lab"]) {
    const html = await (await render(path)).text();
    assert.doesNotMatch(html, /searchText/, path);
    assert.ok(html.length < 120_000, `${path} HTML is ${html.length} bytes`);
  }

  const response = await render("/generated/search-index.json");
  assert.equal(response.status, 200);
  const index = await response.json();
  assert.equal(Object.keys(index).length, 50);
  assert.match(index.loops, /infinite loop/);
});

test("robots.txt allows crawling and points to the sitemap", async () => {
  const response = await render("/robots.txt");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/plain/);
  const text = await response.text();
  assert.match(text, /User-Agent: \*\nAllow: \//);
  assert.match(text, /Sitemap: https:\/\/syntax-voyager\.vercel\.app\/sitemap\.xml/);
});

test("sitemap lists every lesson and view with absolute URLs", async () => {
  const response = await render("/sitemap.xml");
  assert.equal(response.status, 200);
  const xml = await response.text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.equal(urls.length, 54);
  assert.equal(new Set(urls).size, urls.length);
  for (const url of urls) assert.match(url, /^https:\/\/syntax-voyager\.vercel\.app\//);
  assert.ok(urls.includes("https://syntax-voyager.vercel.app/articles"));
  assert.ok(urls.includes("https://syntax-voyager.vercel.app/articles/loops"));
  assert.match(xml, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
});

test("web manifest and theme colour are served", async () => {
  const response = await render("/manifest.webmanifest");
  assert.equal(response.status, 200);
  const manifest = await response.json();
  assert.equal(manifest.start_url, "/");
  assert.ok(manifest.icons.length >= 2);
  const head = (await (await render("/")).text()).split("</head>")[0];
  assert.match(head, /<link rel="manifest" href="\/manifest.webmanifest"/);
  assert.match(head, /<meta name="theme-color" content="#050909"/);
});

function jsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].map(
    (match) => JSON.parse(match[1]),
  );
}

test("lessons carry LearningResource and breadcrumb structured data", async () => {
  const html = await (await render("/articles/loops")).text();
  const [data] = jsonLd(html);
  const lesson = data["@graph"].find((node) => node["@type"] === "LearningResource");
  const crumbs = data["@graph"].find((node) => node["@type"] === "BreadcrumbList");
  assert.equal(lesson.name, "Loops");
  assert.equal(lesson.url, "https://syntax-voyager.vercel.app/articles/loops");
  assert.match(lesson.dateModified, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(lesson.competencyRequired.length > 0);
  assert.equal(crumbs.itemListElement.length, 3);
  assert.match(html, /<meta property="og:type" content="article"/);
  assert.match(html, /<meta property="article:modified_time" content="\d{4}-\d{2}-\d{2}"/);
});

test("the lesson index links all 50 lessons and is linked from home", async () => {
  const response = await render("/articles");
  assert.equal(response.status, 200);
  const html = await response.text();
  const links = new Set([...html.matchAll(/href="\/articles\/([a-z0-9-]+)"/g)].map((m) => m[1]));
  assert.equal(links.size, 50);
  const [data] = jsonLd(html);
  assert.equal(data["@type"], "CollectionPage");
  assert.equal(data.mainEntity.numberOfItems, 50);
  assert.match(html, /<link rel="canonical" href="https:\/\/syntax-voyager\.vercel\.app\/articles"/);

  const home = await (await render("/")).text();
  assert.match(home, /href="\/articles"/);
  assert.equal(jsonLd(home)[0]["@type"], "WebSite");
});

test("lessons render once and are served from cache, mission links included", async () => {
  // Reading ?mission= on the server made every lesson dynamic (no-store, a
  // function call per view). It is read in the browser instead.
  for (const path of ["/articles/loops", "/articles/loops?mission=docking&step=read"]) {
    await render(path);
    const response = await render(path);
    assert.equal(response.status, 200, path);
    const cacheControl = response.headers.get("cache-control") ?? "";
    assert.doesNotMatch(cacheControl, /no-store|private/, `${path}: ${cacheControl}`);
  }
});
