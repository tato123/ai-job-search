# AI fixtures

Pre-authored AI responses read by the **fixture provider** (the default,
tested AI path — see `SPEC.md` §5 and `src/server/ai/provider.ts`).

The fixture provider makes the app run fully offline with results that read like
real frontier-model output. It never calls a network model.

## How a fixture is resolved

For a task `<task>` and input, `runAi` resolves a file under this folder:

```
fixtures/ai/<task>/<key>.json
```

The **key** depends on the task:

| Task              | Key                                             |
| ----------------- | ----------------------------------------------- |
| `rank_job`        | `slugify(company + "-" + title)`                |
| `tailor_cv`       | `slugify(company + "-" + title)`                |
| `cover_letter`    | `slugify(company + "-" + title)`                |
| `extract_profile` | always `default`                                |

`slugify` (exported from `src/server/ai/provider.ts` /
`src/server/ai/fixtures.ts`) lowercases, keeps only `a–z0–9`, and joins runs of
anything else with a single dash:

```
"Acme Corp — Senior React Engineer!"  ->  acme-corp-senior-react-engineer
```

Author job-scoped fixtures by slugging the posting the exact same way (the jobs
ingest and seed script use the same helper, so file names line up).

### Fallback order

1. `<task>/<key>.json` — the exact job-scoped fixture (skipped for
   `extract_profile`, whose key is always `default`).
2. `<task>/default.json` — the shared template / default.
3. For **`rank_job` only**, if neither file exists, a **deterministic keyword
   heuristic** runs so unseeded jobs never break. Same input → same output.
   Other tasks throw if no fixture is found.

## Templating (`tailor_cv`, `cover_letter`)

`default.json` for these two tasks may contain `{{placeholder}}` tokens. After
the JSON is loaded, every string is deep-walked and tokens are replaced from the
current task input (profile + job). Available placeholders:

- Candidate: `{{fullName}}`, `{{firstName}}`, `{{email}}`, `{{phone}}`,
  `{{candidateLocation}}`, `{{headline}}`, `{{summary}}`,
  `{{topSkill}}` (first primary skill), `{{topSkills}}` (up to 3, comma-joined)
- Job: `{{company}}`, `{{title}}`, `{{location}}` (job location — alias
  `{{jobLocation}}`), `{{salary}}`, `{{jobUrl}}`

Unknown tokens are left untouched so typos are caught in review. Job-scoped
fixture files (`<slug>.json`) are treated as literal, hand-authored output and
are **not** interpolated.

## Validation

Every fixture (and every heuristic / remote result) is validated against the
task's zod output schema in `src/server/ai/tasks.ts` before it is returned. A
malformed fixture fails loudly with a descriptive error naming the file.

## Authoring notes

- Match the sample persona only (**Alex Morgan**, `alex.morgan@example.com`).
- Never fabricate skills or experience absent from the profile — mirror the
  repo's honesty rules.
- Fixture content is authored by the Phase 2/3 feature agents; this directory
  ships with the resolution rules and (later) the per-task fixtures.
