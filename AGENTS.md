# Syntax Voyager

A space-themed learning app for programming. README.md explains features, structure and commands; this file holds what is
easy to get wrong.

- Node 24 and npm 11 (`.nvmrc`). `npm ci` with npm 10 rejects the lockfile.
- Lessons live in `content/` and follow `docs/content-contract.md` and `docs/pseudocode-guide.md`. `lib/generated/` is built from them.
- No account, no tracking, no AI at run time, no request to another host. Learning progress stays in the browser, and
  older saved progress must still load.
- `nitro` is pinned on purpose, see README.md.
- Everything that moves by itself follows the "Pause motion" button: canvas code reads `motionClockRef`, not the frame time.
- An `aria-label` contains the visible text. Better: no `aria-label`, and visible text that says enough.
- Long lists of links set `prefetch={false}`.
- Before a pull request: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, then let the `critic` subagent
  (`.claude/agents/critic.md`) review the diff. Every change starts as an issue; the PR says `Closes #n`.
