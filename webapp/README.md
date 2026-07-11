# JobPilot — Job Search Web App

Single-user, local-first web app that turns this repo's Claude Code job-search
workflow into a UI: upload a resume, review matched jobs, generate a tailored CV +
cover letter per job, run a local ATS check on the PDFs, download them, and track
outcomes.

See [`SPEC.md`](./SPEC.md) for the full implementation spec. The full journey works
end to end in fixture mode: upload the sample resume → scan the fixture job portal →
generate a tailored CV + cover letter → run the local ATS check → download and track.

## Tech stack

- **TanStack Start** (React 19, Vite, file-based routing, server functions)
- **Tailwind CSS v4** via `@tailwindcss/vite` (CSS-first config in `src/app.css`)
- **SQLite** at `data/app.db` via **drizzle-orm + better-sqlite3**
- **zod** for validation, **lucide-react** for icons
- **Playwright** (PDF render + screenshots), **node-cron** (scheduler) — used in later phases

## Prerequisites

- **bun** ≥ 1.3 (install + running scripts) — <https://bun.sh>
- **Node.js** ≥ 22.6 (the Vite dev server and the `tsx`-run scripts execute under Node)
- **pdftotext** (poppler) — for resume/PDF text extraction in later phases
  (`brew install poppler`)
- Playwright Chromium (installed on demand in later phases): `bunx playwright install chromium`

> **Why Node + bun?** `bun` is the package manager and script runner, but the
> `better-sqlite3` native addon does **not** load under Bun's runtime
> ([oven-sh/bun#4290](https://github.com/oven-sh/bun/issues/4290)). Everything that
> touches the database therefore runs under **Node**: `bun dev` launches Vite under
> Node automatically, and the `seed`/`screenshot` scripts run via `tsx` (Node) rather
> than `bun <file>` for the same reason. `bun install` and `bun run <script>` work as
> the entry points.

## Install

```bash
cd webapp
bun install
```

## Run the dev server

```bash
bun run dev
# → http://localhost:3000
```

The app shell (sidebar + routes) renders immediately. In Phase 1 every screen shows a
placeholder empty state; Phase 2 fills them in.

## Seed the database

```bash
bun run seed
```

Creates `data/app.db` (the `data/` dir is created automatically and is gitignored),
applies the schema, and writes default settings (`aiProvider=fixture`,
`cronSchedule=off`). Safe to re-run — it's idempotent.

**Migration approach:** the schema is frozen in Phase 1, so `src/server/db/db.ts`
applies idempotent `CREATE TABLE IF NOT EXISTS` DDL every time the DB is opened
(mirrors `schema.ts` one-to-one). No migration folder to manage. `drizzle-kit push`
is also wired (`bun run db:push`) as a convenience.

## Type-check

```bash
bun run typecheck   # tsc --noEmit
```

## Screenshots

```bash
bun run screenshot   # Phase 1 stub; Phase 4 captures every screen at 1440x900 via Playwright
```

## Scripts

| Script | Command | Purpose |
|---|---|---|
| `dev` | `vite dev --port 3000` | Dev server (Vite under Node) |
| `build` | `vite build` | Production build |
| `typecheck` | `tsc --noEmit` | Type check |
| `seed` | `tsx scripts/seed.ts` | Reset job data, ingest the fixture portal, rank all (Node) |
| `build:sample-resume` | `tsx scripts/build-sample-resume.ts` | Render `fixtures/resume/sample-resume.html` → `sample-resume.pdf` (the /profile upload test file) via the Playwright PDF renderer |
| `screenshot` | `tsx scripts/screenshot.ts` | Capture screens (stub) |
| `db:push` | `drizzle-kit push` | Sync schema to DB directly |

## Project layout

See `SPEC.md` §2. Key Phase 1 files:

- `src/routes/__root.tsx` — app shell (232px sidebar + scrolling content)
- `src/routes/*` — the 6 screens (stubs)
- `src/components/*` — shared UI kit (Layout, Sidebar, PageHeader, Card, Button,
  Badge, ScoreBadge, StatusPill, EmptyState)
- `src/server/db/{schema,db}.ts` — DB schema (frozen) + connection/bootstrap
- `src/server/ai/tasks.ts` — AI task zod contracts (frozen)
