# Job Search Web App — Implementation Spec

Single-user, single-machine web application derived from this repo's Claude Code workflow.
The user (a non-technical job seeker) uploads a resume, reviews matched jobs, generates a
tailored CV + cover letter per job, runs a local ATS scan on the generated PDFs, downloads
them to apply, and tracks application outcomes.

**This build runs entirely locally with a fixture-mode AI provider** (pre-authored AI results
on disk). The provider layer is designed so the same app later points at a local llama.cpp/
Ollama server or a frontier API without code changes to features.

---

## 1. Tech stack (pinned decisions — do not substitute)

| Concern | Choice |
|---|---|
| Framework | **TanStack Start** (React 19, file-based routes, server functions) — NOT Next.js |
| Package manager / runtime | **bun** for install + scripts; app runs on Vite dev server |
| Styling | **Tailwind CSS v4** (CSS-first config via `@theme` in app.css) |
| Icons | `lucide-react` |
| DB | SQLite at `webapp/data/app.db` via **drizzle-orm + better-sqlite3** |
| Validation | `zod` |
| PDF generation | **Playwright chromium `page.pdf()`** from HTML templates (print CSS) |
| PDF text extraction | `pdftotext` CLI (poppler, installed on this machine, v26.02) |
| Resume upload formats | PDF (via pdftotext), TXT, MD. DOCX out of scope. |
| Scheduler | `node-cron` (in-process), plus manual "Scan now" button |
| Screenshots | Playwright (v1.61 available via npx) |

All npm dependencies are installed in **Phase 1 only**. Phase 2 agents MUST NOT edit
`package.json` or install packages.

## 2. Directory layout

```
webapp/
├── SPEC.md                     # this file
├── package.json
├── vite.config.ts              # TanStack Start plugin
├── tsconfig.json
├── drizzle.config.ts
├── data/                       # runtime artifacts, gitignored (db, uploads, generated pdfs)
├── fixtures/
│   ├── resume/sample-resume.html   # source for the sample resume PDF
│   ├── resume/sample-resume.pdf    # generated in Phase 3 via the PDF renderer
│   ├── jobs/portal-fixture.json    # ~12 realistic postings (the "portal")
│   └── ai/                     # fixture AI responses (see §5)
│       ├── extract_profile/default.json
│       ├── rank_job/<job-slug>.json + default heuristic (see §5)
│       ├── tailor_cv/<job-slug>.json + default.json
│       └── cover_letter/<job-slug>.json + default.json
├── scripts/
│   ├── seed.ts                 # bun run seed — reset db, ingest fixture portal, rank all
│   └── screenshot.ts           # bun run screenshot — capture all screens to webapp/screenshots/
├── screenshots/                # committed; used in the PR
└── src/
    ├── router.tsx / routeTree.gen.ts / app.css / entry files per TanStack Start conventions
    ├── components/             # shared UI (Phase 1): Layout, Sidebar, Card, Badge, Button,
    │                           # ScoreBadge, EmptyState, PageHeader, StatusPill
    ├── routes/
    │   ├── __root.tsx          # shell: sidebar + content area (Phase 1)
    │   ├── index.tsx           # Job Feed (Phase 2B)
    │   ├── profile.tsx         # Profile (Phase 2A)
    │   ├── jobs.$jobId.tsx     # Job detail + Generate (Phase 2C)
    │   ├── applications.index.tsx   # Tracker (Phase 2D)
    │   ├── applications.$appId.tsx  # Application view: PDFs, ATS report (Phase 2C)
    │   └── settings.tsx        # Settings (Phase 2D)
    └── server/
        ├── db/schema.ts + db.ts     # Phase 1, frozen after
        ├── ai/provider.ts           # provider interface + fixture impl (Phase 2A owns)
        ├── ai/tasks.ts               # task names, zod schemas for each task I/O (Phase 1, frozen)
        ├── profile/                  # extraction, profile server functions (2A)
        ├── jobs/                     # portal adapter interface, fixture adapter, ingest, rank, cron (2B)
        ├── generate/                 # cv/letter generation pipeline, HTML templates (2C)
        ├── pdf/render.ts             # html -> pdf via playwright (2C)
        └── ats/scan.ts               # pdftotext checks + keyword coverage (2C)
```

## 3. Database schema (Phase 1, frozen — Phase 2 agents do not modify)

```ts
profile        (id=1 single row, fullName, email, phone, location, headline,
                summary, links json, constraints json {locations, dealBreakers, targets},
                experiences json[], education json[], skills json {primary[], secondary[]},
                certifications json[], updatedAt)
documents      (id, kind 'resume', filename, path, extractedText, uploadedAt)
jobs           (id, source, externalId, url, title, company, location, remote,
                salary, description, postedAt, deadline, hash UNIQUE, createdAt)
job_matches    (id, jobId FK UNIQUE, scores json {technical,experience,logistics,career},
                overall int 0-100, verdict 'strong'|'good'|'moderate'|'weak',
                strengths json[], gaps json[], status 'new'|'shortlisted'|'dismissed'|'generated'|'applied',
                rankedAt)
applications   (id, jobId FK, cvHtmlPath, cvPdfPath, letterHtmlPath, letterPdfPath,
                atsReport json, tailoringNotes json[], status 'draft'|'downloaded'|'applied'|
                'interview'|'offer'|'rejected'|'no_response', notes, createdAt, updatedAt)
settings       (key PK, value)   -- aiProvider, cronSchedule, etc.
scan_runs      (id, startedAt, finishedAt, found int, new int, error)
```

## 4. Screens & acceptance criteria

Every screen: loading states, empty states with a clear next action, no dead ends.
A first-run user with an empty DB must be guided: feed shows "Upload your resume to get
started" linking to /profile.

1. **/ Job Feed** — header with stats (new jobs, strong fits, applications in flight),
   "Scan now" button (runs ingest+rank, shows progress), job cards sorted by score:
   company, title, location, salary if present, ScoreBadge (color-coded overall), verdict,
   top 2 strengths / 1 gap as chips, deadline urgency flag. Filters: all/new/shortlisted/
   dismissed. Card actions: shortlist, dismiss, open detail.
2. **/profile** — upload zone (drag/drop + picker, PDF/TXT/MD); on upload: extract text,
   run `extract_profile` AI task, show extracted profile as **editable form** (identity,
   summary, experiences list, skills chips, education, constraints incl. deal-breakers);
   save persists; re-upload re-extracts and asks before overwriting edited fields.
   Show "profile completeness" meter.
3. **/jobs/$jobId** — full posting, score breakdown per dimension with bars, strengths/gaps
   lists, "Generate application" primary button → runs tailor_cv + cover_letter + PDF render
   + ATS scan with a step progress indicator, then navigates to the application view.
4. **/applications/$appId** — side-by-side PDF previews (iframe embed of the generated CV
   and letter), tailoring notes ("what was emphasized and why"), **ATS report card**
   (parseability checks with pass/fail, contact-info presence, keyword coverage table:
   term / in posting / in CV / status), download buttons, "Mark as applied".
5. **/applications (Tracker)** — table of all applications: company, role, status pill
   (editable inline via select), dates, notes (inline edit), link to application view.
   Status flow: draft → downloaded → applied → interview/offer/rejected/no_response.
6. **/settings** — AI provider mode (shows "Fixture (local test)" active; fields for
   OpenAI-compatible base URL/model and Anthropic key, persisted but inert in fixture mode),
   scan schedule (cron presets: hourly/daily/off), data reset button (clears jobs+applications,
   keeps profile).

## 5. AI provider layer

```ts
// server/ai/tasks.ts (Phase 1, frozen)
type AiTask = 'extract_profile' | 'rank_job' | 'tailor_cv' | 'cover_letter'
runAi<T extends AiTask>(task: T, input: TaskInput[T]): Promise<TaskOutput[T]>
```
Zod schemas define each task's I/O. Implementations:
- **fixture** (default, `AI_PROVIDER=fixture`): resolve `fixtures/ai/<task>/<key>.json`
  where key = job slug (kebab company-title) for job-scoped tasks, else `default.json`.
  If no fixture exists for `rank_job`, compute a **deterministic heuristic** (keyword
  overlap between posting text and profile skills, scaled 35–92) so unseeded jobs never
  break. `tailor_cv`/`cover_letter` fall back to `default.json` templates interpolated
  with profile + job fields ({{fullName}}, {{company}}, {{title}}, etc.).
- **openai-compatible**: POST base_url/chat/completions, JSON mode; **anthropic**: messages
  API. Both implemented but untested in this build (fixture is the test path). Keep thin.

Fixture content quality matters: fixtures are authored during Phase 2/3 and must read like
real frontier-model output (the tailored CVs must genuinely reflect the job's requirements).
Never fabricate skills absent from the sample profile — mirror this repo's honesty rules.

## 6. Generation pipeline (Phase 2C)

`generateApplication(jobId)`:
1. `tailor_cv` → structured CV JSON (summary, selected/reordered experience bullets,
   skills ordered by relevance, tailoringNotes[])
2. `cover_letter` → structured letter JSON (greeting, 3–4 paragraphs, closing)
3. Render both through HTML templates (`server/generate/templates/cv.ts`, `letter.ts`) —
   clean single-column, print-CSS, Letter/A4, embedded system font stack, ATS-friendly
   (no columns/tables for core content, contact info as literal text)
4. `pdf/render.ts`: playwright chromium → `data/generated/<appId>/cv.pdf` + `letter.pdf`
5. `ats/scan.ts` on the CV PDF: pdftotext extraction → checks: no `(cid:`/`�`, email+phone
   literal presence, extraction non-empty & ordered, keyword coverage (top ~15 salient
   posting terms via deterministic tf scoring against CV text; each: covered/missing)
6. Persist application row + report; match status → 'generated'

## 7. Design system ("beautiful, easy to understand")

- Light theme only. Background `#fafafa` (zinc-50), content cards white with `zinc-200`
  borders, radius `12px`, shadow only on hover/elevation moments.
- Accent: **indigo-600** for primary actions; score colors: emerald (≥75), amber (50–74),
  red (<50). Status pills: muted pastel backgrounds with darker text.
- Type: system font stack (`-apple-system, Inter, Segoe UI, sans-serif`), `text-zinc-900`
  headings / `text-zinc-500` secondary. Generous whitespace: 24px card padding, 32px page
  gutters, max content width 1100px centered.
- Sidebar: 232px fixed, app name "JobPilot" + lucide icons (Home, User, FolderKanban → feed,
  profile, tracker + Settings at bottom), active item indigo tint. Content area scrolls.
- Non-technical-user language everywhere: "Scan for new jobs", "Great fit", "Needs review" —
  no jargon (no "LLM", "fixture", "rank score" → "match score").

## 8. Phase plan & file ownership (for parallel agents)

- **Phase 1 (one agent):** scaffold everything in §2 marked Phase 1: app boots, Tailwind
  works, all 6 routes exist as stubs rendering PageHeader inside the shared Layout, DB
  schema + migrations + db.ts, ai/tasks.ts schemas, ALL dependencies installed, README with
  run instructions. `bun dev` serves; commit on the feature branch.
- **Phase 2 (four parallel agents, worktrees):** own ONLY their files per §2 annotations.
  Shared files (`__root.tsx`, components/, schema.ts, tasks.ts, package.json, app.css) are
  READ-ONLY; if a shared change seems needed, note it in the final report instead of editing.
  New shared-looking components go in the feature's own folder. Verify with
  `bun run typecheck` (tsc --noEmit); do not run dev servers.
  - **2A profile**: routes/profile.tsx, server/profile/*, server/ai/provider.ts (+ fixture
    extract_profile), fixtures/ai/extract_profile/*
  - **2B jobs**: routes/index.tsx, server/jobs/*, fixtures/jobs/*, fixtures/ai/rank_job/*
  - **2C generate**: routes/jobs.$jobId.tsx, routes/applications.$appId.tsx,
    server/generate/*, server/pdf/*, server/ats/*, fixtures/ai/tailor_cv/*, cover_letter/*
  - **2D tracker+settings**: routes/applications.index.tsx, routes/settings.tsx,
    server/settings/*, scripts/seed.ts, fixtures/resume/sample-resume.html
- **Phase 3 (one agent):** merge fixes, generate sample-resume.pdf via pdf/render.ts, run
  seed, drive the full flow on a live dev server (upload sample resume → scan → generate on
  2 jobs → ATS report renders → download works → tracker updates), fix what breaks.
- **Phase 4:** scripts/screenshot.ts captures every screen (feed empty + populated, profile
  post-extraction, job detail, application view w/ ATS report, tracker, settings) at
  1440×900; reviewer agent critiques against §7 and general UX quality; fixer applies;
  re-screenshot. Screenshots land in webapp/screenshots/.
- **Phase 5:** full clean-checkout build check, PR.

## 9. Verification bar (Phase 3/5)

- `bun install && bun run seed && bun dev` from a fresh checkout works on macOS.
- Full user journey passes without console errors.
- Generated CV PDF passes its own ATS scan (no extraction garbage, contact present).
- No real personal data anywhere — sample persona only ("Alex Morgan", alex.morgan@example.com).
