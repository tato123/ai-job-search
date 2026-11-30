import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { AiTask, TaskInput } from '~/server/ai/tasks'

/*
 * Fixture resolution + templating helpers for the fixture AI provider (SPEC §5).
 *
 * Fixtures live on disk under webapp/fixtures/ai/<task>/<key>.json where
 *   key = slugify(company + '-' + title)  for job-scoped tasks
 *         (rank_job, tailor_cv, cover_letter)
 *   key = 'default'                        for everything else (extract_profile)
 * A missing job-scoped fixture falls back to <task>/default.json.
 *
 * `slugify` is exported so other modules (fixture authors, the jobs ingest, the
 * seed script) key their fixture files exactly the same way we resolve them.
 */

/** Base directory that holds the per-task fixture folders. */
export const FIXTURES_AI_DIR = resolve(process.cwd(), 'fixtures', 'ai')

/** Tasks whose fixtures are keyed per job posting (company + title). */
export const JOB_SCOPED_TASKS: ReadonlySet<AiTask> = new Set<AiTask>([
  'rank_job',
  'tailor_cv',
  'cover_letter',
])

/**
 * Normalize any text to a lowercase, alphanumeric, kebab-case slug.
 * "Acme Corp — Senior React Engineer!" -> "acme-corp-senior-react-engineer".
 * Used as the fixture file key; MUST stay stable so authored fixtures resolve.
 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-') // any run of non-alnum -> single dash
    .replace(/^-+|-+$/g, '') // trim leading/trailing dashes
}

/** Input shapes carry an optional `job`; narrow without importing every schema. */
interface MaybeJobScoped {
  job?: { company?: string; title?: string }
}

/**
 * Compute the fixture file key (without extension) for a task + input.
 * Job-scoped tasks use slugify(company-title); all others use 'default'.
 */
export function fixtureKey<T extends AiTask>(
  task: T,
  input: TaskInput[T],
): string {
  if (JOB_SCOPED_TASKS.has(task)) {
    const job = (input as MaybeJobScoped).job
    if (job?.company || job?.title) {
      return slugify(`${job.company ?? ''}-${job.title ?? ''}`)
    }
  }
  return 'default'
}

export interface ResolvedFixture {
  /** Absolute path that was read. */
  path: string
  /** Parsed JSON payload. */
  data: unknown
  /** Whether this came from the default.json fallback rather than the exact key. */
  isDefault: boolean
}

/**
 * Resolve + read a task's fixture: try the exact key first, then default.json.
 * Returns null when neither file exists (callers decide the fallback, e.g. the
 * deterministic heuristic for rank_job).
 */
export function loadFixture<T extends AiTask>(
  task: T,
  input: TaskInput[T],
): ResolvedFixture | null {
  const key = fixtureKey(task, input)
  const dir = resolve(FIXTURES_AI_DIR, task)

  const candidates: Array<{ path: string; isDefault: boolean }> = []
  if (key !== 'default') {
    candidates.push({ path: resolve(dir, `${key}.json`), isDefault: false })
  }
  candidates.push({ path: resolve(dir, 'default.json'), isDefault: true })

  for (const { path, isDefault } of candidates) {
    if (!existsSync(path)) continue
    let raw: string
    try {
      raw = readFileSync(path, 'utf8')
    } catch (err) {
      throw new Error(`Failed to read AI fixture ${path}: ${String(err)}`)
    }
    try {
      return { path, data: JSON.parse(raw), isDefault }
    } catch (err) {
      throw new Error(`AI fixture ${path} is not valid JSON: ${String(err)}`)
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// {{placeholder}} interpolation
// ---------------------------------------------------------------------------

/**
 * Build the placeholder map from a task input (profile + job). Used to
 * interpolate template fixtures (tailor_cv / cover_letter default.json).
 *
 * Available placeholders:
 *   Candidate:  {{fullName}} {{firstName}} {{email}} {{phone}}
 *               {{candidateLocation}} {{headline}} {{summary}}
 *               {{topSkill}}  (primary skill #1)
 *               {{topSkills}} (up to 3 primary skills, comma-joined)
 *   Job:        {{company}} {{title}} {{location}} (== job location)
 *               {{jobLocation}} {{salary}} {{jobUrl}}
 *
 * Unknown placeholders are left untouched so typos surface in review instead of
 * silently blanking content.
 */
export function buildPlaceholders(input: unknown): Record<string, string> {
  const i = (input ?? {}) as {
    profile?: {
      fullName?: string
      email?: string
      phone?: string
      location?: string
      headline?: string
      summary?: string
      skills?: { primary?: string[] }
    }
    job?: {
      company?: string
      title?: string
      location?: string
      salary?: string
      url?: string
    }
  }
  const p = i.profile ?? {}
  const j = i.job ?? {}
  const primary = p.skills?.primary ?? []

  return {
    fullName: p.fullName ?? '',
    firstName: (p.fullName ?? '').split(/\s+/)[0] ?? '',
    email: p.email ?? '',
    phone: p.phone ?? '',
    candidateLocation: p.location ?? '',
    headline: p.headline ?? '',
    summary: p.summary ?? '',
    topSkill: primary[0] ?? '',
    topSkills: primary.slice(0, 3).join(', '),
    company: j.company ?? '',
    title: j.title ?? '',
    location: j.location ?? '',
    jobLocation: j.location ?? '',
    salary: j.salary ?? '',
    jobUrl: j.url ?? '',
  }
}

const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g

/** Replace {{key}} tokens in a single string from the placeholder map. */
export function interpolateString(
  value: string,
  vars: Record<string, string>,
): string {
  return value.replace(PLACEHOLDER_RE, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : match,
  )
}

/**
 * Deep-walk any JSON value, interpolating {{placeholder}} tokens in every
 * string. Objects/arrays are rebuilt; other primitives pass through.
 */
export function interpolateDeep<V>(value: V, vars: Record<string, string>): V {
  if (typeof value === 'string') {
    return interpolateString(value, vars) as unknown as V
  }
  if (Array.isArray(value)) {
    return value.map((v) => interpolateDeep(v, vars)) as unknown as V
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = interpolateDeep(v, vars)
    }
    return out as unknown as V
  }
  return value
}
