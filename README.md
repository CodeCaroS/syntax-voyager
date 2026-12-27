# Syntax Voyager

**Learn programming as a map, not a list.** Syntax Voyager turns 50 connected
programming and software-engineering lessons into an explorable galaxy. You read a
lesson, prove the concept in a step-by-step pseudocode simulator, and unlock
the next sector of the map.

[![CI](https://github.com/CodeCaroS/syntax-voyager/actions/workflows/ci.yml/badge.svg)](https://github.com/CodeCaroS/syntax-voyager/actions/workflows/ci.yml)
![Node 24](https://img.shields.io/badge/node-24.x-339933)
![No account needed](https://img.shields.io/badge/account-not%20needed-0b7285)
[![License: MIT](https://img.shields.io/badge/license-MIT-63e6d1)](LICENSE)

**[Open the live app →](https://syntax-voyager.vercel.app)**

![Syntax Voyager: 5 knowledge galaxies, flight plans, pseudocode simulator](public/og.jpg)

No sign-up, no tracking, no AI at runtime. Your progress stays in your browser.

---

## Contents

- [How learning works](#how-learning-works)
- [Features](#features)
- [Quick start](#quick-start)
- [Scripts](#scripts)
- [How it is built](#how-it-is-built)
- [Writing lessons](#writing-lessons)
- [Testing](#testing)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Privacy, accessibility, and AI transparency](#privacy-accessibility-and-ai-transparency)
- [Project status](#project-status)

## How learning works

1. **Explore.** Every lesson is a star. Lines between stars show which
   concepts build on each other.
2. **Read.** Each lesson has a goal, worked pseudocode examples, exercises,
   and links to its prerequisites.
3. **Simulate.** Run the lesson's program one instruction at a time and watch
   variables, output and the call stack change.
4. **Unlock.** Master a sector's lessons, answer its black-hole checkpoint,
   and the next sector comes online.

Here is the kind of program you step through in the simulator:

```text
SET fuel TO 40
SET burn TO 15

WHILE fuel IS AT LEAST burn
    SET fuel TO fuel - burn
    DISPLAY "Burn complete, fuel left: " + fuel
END WHILE
```

## Features

| Area | What you get |
| --- | --- |
| **Knowledge galaxy** | 50 lessons in 5 sectors: Origin sector, Systems frontier, Algorithm belt, Reliability expanse, Engineering outpost. Drag, zoom, search, or move with the keyboard. |
| **Lessons** | Prerequisites, related lessons, an on-page heading navigator, and exercises with hidden solutions. |
| **Language bridge** | Shows lesson pseudocode next to TypeScript, Python, Java, and PHP, wherever the example can be translated. |
| **Flight simulator** | 15 missions with an editable program, step-by-step trace, variables, output, call stack, loop protection, and automatic checks. |
| **Mission Control** | 5 learning routes (from *Cadet launch* to *Engineering officer*), 4 guided expeditions, and progress across all sectors. |
| **Sector gates** | 4 black-hole checkpoints. You unlock the next sector by finishing the current one and answering a concept question. |

## Quick start

Requires **Node.js 24**.

```bash
git clone https://github.com/CodeCaroS/syntax-voyager.git
cd syntax-voyager
npm install
npm run dev
```

Open the URL that the dev server prints. Lesson content is regenerated from
`content/lessons/*.md` every time `dev`, `build`, or `typecheck` starts.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Builds the content, then starts the Vite dev server with hot reload. |
| `npm run build` | Builds the content, then the production server into `.output/`. |
| `npm start` | Serves the production build (`PORT` and `HOST` are honoured). |
| `npm test` | Builds, then runs the unit, interpreter, config, and server-render tests. |
| `npm run test:e2e` | Runs the Playwright suite in Chromium against the production build. |
| `npm run lint` | Runs ESLint. |
| `npm run typecheck` | Builds the content, then runs `tsc --noEmit`. |
| `npm run content:build` | Validates every lesson and writes `lib/generated/content.json`. |

## How it is built

- **React 19 and [vinext](https://github.com/cloudflare/vinext) 1.x on Vite.**
  vinext provides the Next.js App Router API on Vite.
- **[Nitro](https://nitro.build)** packages the server for Vercel. Locally it
  builds a Node server.
- **Canvas 2D** draws the galaxy. **three.js** renders only the black-hole gate
  and is loaded when the gate first appears.
- **Markdown** lessons are validated at build time and rendered with
  `react-markdown`. Their HTML is sanitized.
- **Search engines** get server-rendered HTML, a sitemap, canonical URLs, and
  schema.org data (`LearningResource` and breadcrumbs per lesson, an
  `ItemList` on the lesson index). The canvas galaxy is backed by a plain
  linked index at `/articles`.

```text
app/                     Routes only (App Router)
  articles/                Lesson index (all 50 lessons by sector)
  articles/[id]/           Lesson pages
  lab/                     Flight simulator
  mission-control/         Routes, expeditions, progress
  layout.tsx, page.tsx     Shell, metadata, galaxy home
  not-found.tsx            404 page
  robots.ts, sitemap.ts    Crawl rules and a sitemap of every view and lesson
  manifest.ts              Web app manifest
components/              UI: galaxy, black-hole gate, simulator, Mission Control
hooks/                   useVoyageProgress (browser-local progress)
lib/
  voyage.ts                Sectors, gates, routes, expeditions, missions, unlock rules
  pseudocode.ts            Bounded pseudocode interpreter (400-step limit)
  language-bridge.ts       Pseudocode to TypeScript, Python, Java, PHP
  content.ts               Typed access to the generated lesson bundle
  seo.ts                   Canonical URLs, link-preview metadata, structured data URLs
  generated/               Build output of content:build (git-ignored)
styles/                  Global and spacecraft theme CSS
content/lessons/         The 50 lessons (Markdown + front matter)
docs/                    Content contract, pseudocode guide, policies, plans
scripts/                 Content build and Windows helper
tests/
  unit/                    Interpreter, learning rules, config guards
  integration/             Real production server: HTML, status codes, metadata
  e2e/                     Playwright learning journeys
public/                  Static assets (generated/ holds the lazy search index)
```

Lesson front matter is the single source of truth for ordering, prerequisites,
and graph edges. Routes, sectors, and missions reference lessons by ID and
never copy their content.

## Writing lessons

1. Add `content/lessons/<id>.md` with the front matter described in the
   [content contract](docs/content-contract.md).
2. Write examples in the notation from the
   [pseudocode guide](docs/pseudocode-guide.md), inside ` ```text ` fences.
3. Run `npm run content:build`. It fails with a clear message when an ID,
   prerequisite, relation, or order is wrong.

Lessons start as `status: draft`, which the app labels *Draft · sources
pending review*. To set `status: published`, a lesson needs at least one
entry in `sources`. The build enforces this rule.

## Testing

```bash
npm run lint
npm run typecheck
npm test
npm run test:e2e
```

- **`npm test`** starts the real production server and checks the rendered
  HTML, status codes, and metadata. It also runs every bundled simulator
  mission through the interpreter.
- **`npm run test:e2e`** follows complete learning journeys in Chromium:
  missions, gates, mastery, storage reset, and responsive layouts from small
  phones to laptops.

GitHub Actions runs all four checks on every push.

## Deployment

The app deploys to **Vercel** with no extra configuration. `vercel.json` runs
`npm run build`, and Nitro detects Vercel and writes its Build Output API.

| Variable | Default | Purpose |
| --- | --- | --- |
| `SITE_URL` | `https://syntax-voyager.vercel.app` | Origin used for canonical URLs and link-preview images. |

> [!NOTE]
> `nitro` is pinned to `3.0.260610-beta`. Version `3.0.261103-rc` answers
> unknown lessons with HTTP 200 instead of 404. Before you upgrade it, check
> that `/articles/<unknown>` still returns 404. A test in
> `tests/unit/vercel-config.test.mjs` guards the pin.

## Troubleshooting

**`EPERM` on Windows inside OneDrive.** Run the script through the
mapped-drive helper:

```powershell
.\scripts\run-node-safe.ps1 -NpmScript test
```

**`Filename too long` on Windows during clone or install.** The project path is
too long. Clone it into a short folder such as `C:\src\syntax-voyager`, or
enable long paths with `git config --global core.longpaths true`.

**Playwright cannot find a browser.** Run
`npx playwright install --with-deps chromium` once.

## Privacy, accessibility, and AI transparency

- **Privacy.** Progress is stored only in this browser's `localStorage`. If
  storage is full or blocked, progress lasts for the current page only. There
  are no accounts, analytics, or remote code runners. A strict Content Security
  Policy allows scripts, styles, and requests only from the app's own origin.
- **Accessibility.** Every learning flow works with the keyboard and honours
  reduced-motion settings. Each view starts with a skip link and has one
  `<h1>`, text meets WCAG AA contrast, and axe reports no violations on any
  view from 320px phones (portrait and landscape) to 2560px screens.
- **AI.** Generative AI tools assisted with the code, copy, and lesson content.
  The running app does not include or call an AI model.

<details>
<summary><strong>EU AI Act context</strong> (voluntary transparency disclosure)</summary>

**Voluntary transparency disclosure:** This project was created with assistance
from AI-based development tools. Human review remains necessary, and the
maintainer remains responsible for the published code, documentation, and
learning content.

Repository-level controls for future AI-assisted changes are documented in the
[AI use and human review policy](docs/ai-use-policy.md).

AI assistance during development does not by itself make the resulting software
an AI system under Regulation (EU) 2024/1689. Based on the project's current
functionality, the application does not include, invoke, or expose an AI model
at runtime. Any future integration of AI functionality must be assessed
separately according to its functionality, intended purpose, provider or
deployer roles, outputs, and concrete use context.

Article 50 establishes transparency obligations for providers and deployers of
certain AI systems; it is not a universal compliance badge for repositories
developed with AI assistance. This notice is a voluntary disclosure, not a
claim of conformity, certification, legal advice, or final risk classification.
It does not replace any disclosure, technical marking, or operational obligation
that may apply to an AI system or its outputs.

Where Article 4 applies, the responsible provider or deployer must, to its best
extent, take measures to ensure an appropriate level of AI literacy among staff
and others operating or using AI systems on its behalf. A repository notice
does not satisfy those operational duties.

Legal context reviewed **31 July 2026**. The European Commission identifies
**2 August 2026** as the Regulation's general application date, subject to
staged exceptions. Check the official sources for later changes:

- [Regulation (EU) 2024/1689 — official text on EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng)
- [Article 4 — AI literacy](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-4)
- [Article 50 — transparency obligations](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50)
- [European Commission overview and application timeline](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai)

</details>

## Project status

- **Contributions.** This repository does not accept external contributions
  or pull requests.
- **Background.** See the [project plan](docs/project-plan.md) and the
  [beginner usability study](docs/usability-study.md).
- **Security.** Report vulnerabilities as described in
  [SECURITY.md](SECURITY.md), not in a public issue.
- **License.** [MIT](LICENSE). This covers the code and the lesson content
  in `content/lessons/`.
