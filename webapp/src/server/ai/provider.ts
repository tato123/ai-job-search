import type { z } from 'zod'
import { getDb } from '~/server/db/db'
import { settings } from '~/server/db/schema'
import {
  taskSchemas,
  type AiTask,
  type RankJobResult,
  type RunAi,
  type TaskInput,
} from '~/server/ai/tasks'
import {
  buildPlaceholders,
  interpolateDeep,
  loadFixture,
  slugify,
} from '~/server/ai/fixtures'

/*
 * AI provider layer (SPEC §5).
 *
 * `runAi(task, input)` dispatches on the `aiProvider` setting:
 *   'fixture'            -> on-disk fixtures + deterministic heuristic (default,
 *                           the tested path; make it excellent)
 *   'openai-compatible'  -> POST <openaiBaseUrl>/chat/completions (JSON mode)
 *   'anthropic'          -> POST the Anthropic messages API
 *
 * Every path validates its result against taskSchemas[task].output before
 * returning, so features can trust the shape unconditionally.
 */

// Re-export so fixture authors / ingest / seed key files identically to us.
export { slugify }

type ProviderMode = 'fixture' | 'openai-compatible' | 'anthropic'

// ---------------------------------------------------------------------------
// Settings access
// ---------------------------------------------------------------------------

/** Load the settings table into a plain key/value map. */
function loadSettings(): Record<string, string> {
  const db = getDb()
  const rows = db.select().from(settings).all()
  const map: Record<string, string> = {}
  for (const row of rows) {
    if (row.value != null) map[row.key] = row.value
  }
  return map
}

function resolveProvider(map: Record<string, string>): ProviderMode {
  const raw = (map.aiProvider ?? '').trim()
  if (raw === 'openai-compatible' || raw === 'anthropic') return raw
  return 'fixture'
}

// ---------------------------------------------------------------------------
// Output validation
// ---------------------------------------------------------------------------

/** Parse+validate a candidate result against the task's output schema. */
function validateOutput<T extends AiTask>(
  task: T,
  result: unknown,
  source: string,
): unknown {
  const schema = taskSchemas[task].output as z.ZodTypeAny
  const parsed = schema.safeParse(result)
  if (!parsed.success) {
    throw new Error(
      `AI output for task "${task}" (${source}) failed schema validation:\n` +
        parsed.error.issues
          .map((i) => `  • ${i.path.join('.') || '(root)'}: ${i.message}`)
          .join('\n'),
    )
  }
  return parsed.data
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

export const runAi = (async <T extends AiTask>(
  task: T,
  input: TaskInput[T],
): Promise<unknown> => {
  const map = loadSettings()
  const provider = resolveProvider(map)

  switch (provider) {
    case 'openai-compatible':
      return runOpenAiCompatible(task, input, map)
    case 'anthropic':
      return runAnthropic(task, input, map)
    default:
      return runFixture(task, input)
  }
}) as RunAi

// ---------------------------------------------------------------------------
// Fixture provider (the tested path)
// ---------------------------------------------------------------------------

/**
 * Tasks whose fixtures may contain {{placeholder}} template tokens filled from
 * the task input (profile + job). rank_job fixtures are literal scores.
 */
const TEMPLATED_TASKS: ReadonlySet<AiTask> = new Set<AiTask>([
  'tailor_cv',
  'cover_letter',
])

async function runFixture<T extends AiTask>(
  task: T,
  input: TaskInput[T],
): Promise<unknown> {
  const fixture = loadFixture(task, input)

  if (fixture) {
    let data = fixture.data
    if (TEMPLATED_TASKS.has(task)) {
      data = interpolateDeep(data, buildPlaceholders(input))
    }
    return validateOutput(task, data, `fixture ${fixture.path}`)
  }

  // No fixture on disk. rank_job has a deterministic heuristic so unseeded jobs
  // never break; the other tasks require an authored fixture.
  if (task === 'rank_job') {
    const result = heuristicRank(input as TaskInput['rank_job'])
    return validateOutput(task, result, 'heuristic')
  }

  throw new Error(
    `No fixture found for task "${task}" and no fallback available. ` +
      `Expected fixtures/ai/${task}/default.json (or a job-slug fixture).`,
  )
}

// ---------------------------------------------------------------------------
// Deterministic rank_job heuristic
// ---------------------------------------------------------------------------

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'you', 'our', 'are', 'will', 'this', 'that',
  'have', 'has', 'from', 'your', 'who', 'was', 'were', 'they', 'their', 'them',
  'not', 'but', 'all', 'can', 'out', 'use', 'any', 'how', 'why', 'per', 'via',
  'a', 'an', 'to', 'of', 'in', 'on', 'is', 'as', 'at', 'be', 'by', 'or', 'we',
  'us', 'it', 'if', 'do', 'up', 'so', 'no', 'my', 'me', 'he', 'she',
  'work', 'team', 'role', 'job', 'help', 'join', 'looking', 'seeking', 'need',
  'years', 'year', 'experience', 'strong', 'ability', 'skills', 'including',
  'across', 'within', 'about', 'into', 'other', 'more', 'most', 'well', 'able',
  'plus', 'like', 'also', 'both', 'while', 'must', 'should', 'would', 'could',
])

/** Tokenize free text into a set of meaningful lowercase words. */
function tokenSet(text: string): Set<string> {
  const set = new Set<string>()
  for (const raw of text.toLowerCase().split(/[^a-z0-9+#.]+/)) {
    const t = raw.replace(/^[.]+|[.]+$/g, '')
    if (t.length < 2) continue
    if (STOPWORDS.has(t)) continue
    set.add(t)
  }
  return set
}

/** Does `postingText` contain `term` as a whole word / phrase (case-insensitive)? */
function postingContains(postingLower: string, term: string): boolean {
  const t = term.toLowerCase().trim()
  if (!t) return false
  // Word-boundary-ish match; escape regex metacharacters in the term.
  const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(
    postingLower,
  )
}

/** Scale a 0..1 ratio into the 35..92 band the spec mandates. */
function scaleScore(ratio: number): number {
  const clamped = Math.max(0, Math.min(1, ratio))
  return Math.round(35 + clamped * (92 - 35))
}

/**
 * Deterministic keyword-overlap ranking. Same input always yields the same
 * output — no randomness, no clock. Produces per-dimension scores, an overall
 * score in 35..92, a verdict, and honest strengths/gaps from the actual matched
 * and missing terms.
 */
export function heuristicRank(input: TaskInput['rank_job']): RankJobResult {
  const { profile, job } = input
  const postingLower = `${job.title}\n${job.description}`.toLowerCase()
  const postingTokens = tokenSet(`${job.title} ${job.description}`)

  const primary = profile.skills?.primary ?? []
  const secondary = profile.skills?.secondary ?? []

  // --- Technical: skill overlap, primary weighted 2x ---
  const matchedPrimary = primary.filter((s) => postingContains(postingLower, s))
  const matchedSecondary = secondary.filter((s) =>
    postingContains(postingLower, s),
  )
  const skillWeightTotal = primary.length * 2 + secondary.length
  const skillWeightMatched =
    matchedPrimary.length * 2 + matchedSecondary.length
  const technicalRatio =
    skillWeightTotal > 0 ? skillWeightMatched / skillWeightTotal : 0.5
  const technical = scaleScore(technicalRatio)

  // --- Experience: overlap of experience keywords with the posting ---
  const expTerms = new Set<string>()
  for (const exp of profile.experiences ?? []) {
    for (const w of tokenSet(exp.title)) expTerms.add(w)
    for (const b of exp.bullets ?? []) {
      for (const w of tokenSet(b)) expTerms.add(w)
    }
  }
  const matchedExpTerms = [...expTerms].filter((t) => postingTokens.has(t))
  const experienceRatio =
    expTerms.size > 0 ? matchedExpTerms.length / Math.min(expTerms.size, 40) : 0.5
  const experience = scaleScore(experienceRatio)

  // --- Logistics: location / remote fit ---
  const locations = profile.constraints?.locations ?? []
  const jobLoc = (job.location ?? '').toLowerCase()
  let logisticsRatio: number
  if (job.remote) {
    logisticsRatio = 1
  } else if (!jobLoc) {
    logisticsRatio = 0.6 // unknown location
  } else {
    const profileLocTokens = tokenSet(
      `${profile.location ?? ''} ${locations.join(' ')}`,
    )
    const jobLocTokens = tokenSet(jobLoc)
    const overlap = [...jobLocTokens].some((t) => profileLocTokens.has(t))
    logisticsRatio = overlap ? 0.9 : 0.4
  }
  const logistics = scaleScore(logisticsRatio)

  // --- Career: alignment with target sectors/companies ---
  const targets = profile.constraints?.targets ?? []
  let careerRatio: number
  if (targets.length > 0) {
    const matchedTargets = targets.filter(
      (t) =>
        postingContains(postingLower, t) ||
        postingContains(job.company.toLowerCase(), t),
    )
    // Blend target overlap with the technical signal so it is never zero.
    careerRatio = 0.35 + (matchedTargets.length / targets.length) * 0.4 +
      technicalRatio * 0.25
  } else {
    careerRatio = 0.45 + technicalRatio * 0.35
  }
  const career = scaleScore(careerRatio)

  // --- Overall: weighted blend, kept in the 35..92 band ---
  const overallRaw =
    technical * 0.4 + experience * 0.3 + logistics * 0.15 + career * 0.15
  const overall = Math.max(35, Math.min(92, Math.round(overallRaw)))

  const verdict: RankJobResult['verdict'] =
    overall >= 78
      ? 'strong'
      : overall >= 65
        ? 'good'
        : overall >= 50
          ? 'moderate'
          : 'weak'

  // --- Honest strengths from actual matched terms ---
  const strengths: string[] = []
  if (matchedPrimary.length > 0) {
    strengths.push(
      `Your core skills line up with this role: ${matchedPrimary
        .slice(0, 4)
        .join(', ')}.`,
    )
  }
  if (matchedSecondary.length > 0 && strengths.length < 3) {
    strengths.push(
      `You also bring supporting experience with ${matchedSecondary
        .slice(0, 3)
        .join(', ')}.`,
    )
  }
  if (job.remote) {
    strengths.push('This role is remote, which fits how you want to work.')
  } else if (logisticsRatio >= 0.9 && jobLoc) {
    strengths.push(`The location (${job.location}) works for you.`)
  }
  if (strengths.length === 0) {
    strengths.push(
      'There is some overlap between your background and this posting.',
    )
  }

  // --- Honest gaps from missing skills / prominent posting terms ---
  const gaps: string[] = []
  const missingPrimary = primary.filter(
    (s) => !postingContains(postingLower, s),
  )
  // Prominent posting terms the profile doesn't cover at all.
  const profileVocab = new Set<string>([
    ...primary.map((s) => s.toLowerCase()),
    ...secondary.map((s) => s.toLowerCase()),
    ...expTerms,
  ])
  const uncoveredPostingTerms = [...postingTokens]
    .filter((t) => t.length >= 4 && !profileVocab.has(t))
    .sort()
    .slice(0, 3)

  if (technicalRatio < 0.5 && uncoveredPostingTerms.length > 0) {
    gaps.push(
      `The posting emphasizes ${uncoveredPostingTerms.join(
        ', ',
      )}, which isn't prominent in your profile.`,
    )
  }
  if (!job.remote && logisticsRatio <= 0.4 && jobLoc) {
    gaps.push(
      `The role is based in ${job.location}, which may not match your location preferences.`,
    )
  }
  if (missingPrimary.length > 0 && gaps.length < 2) {
    gaps.push(
      `This posting doesn't call out some of your strengths (${missingPrimary
        .slice(0, 3)
        .join(', ')}), so lead with the overlap.`,
    )
  }
  if (gaps.length === 0) {
    gaps.push('No major gaps stand out — review the full posting to confirm.')
  }

  const summary =
    verdict === 'strong'
      ? 'Great fit — your skills strongly match this role.'
      : verdict === 'good'
        ? 'Good fit — solid overlap with your background.'
        : verdict === 'moderate'
          ? 'Worth a look — partial match, some gaps to weigh.'
          : 'Weaker match — likely a stretch for your current profile.'

  return {
    scores: { technical, experience, logistics, career },
    overall,
    verdict,
    strengths,
    gaps,
    summary,
  }
}

// ---------------------------------------------------------------------------
// Remote providers (untested in this build — kept thin + clearly structured)
// ---------------------------------------------------------------------------

/**
 * Concise per-task system prompts. Each instructs the model to return ONLY a
 * JSON object matching the task's zod output schema (see server/ai/tasks.ts).
 */
const SYSTEM_PROMPTS: Record<AiTask, string> = {
  extract_profile:
    'You extract a structured candidate profile from resume text. Return ONLY a JSON object with keys: fullName, email, phone, location, headline, summary, links[{label,url}], constraints{locations[],dealBreakers[],targets[]}, experiences[{title,company,location,startDate,endDate,current,bullets[]}], education[{degree,field,institution,startYear,endYear,details}], skills{primary[],secondary[]}, certifications[{name,hours,completed}]. Never invent skills or experience not present in the text.',
  rank_job:
    'You assess how well a candidate profile matches a job posting. Return ONLY a JSON object: scores{technical,experience,logistics,career} each 0-100, overall 0-100, verdict one of "strong"|"good"|"moderate"|"weak", strengths[] honest short strings, gaps[] honest short strings, summary one user-facing sentence. Be honest; never fabricate matches.',
  tailor_cv:
    'You tailor a candidate CV to a specific job. Using ONLY facts from the profile, return ONLY a JSON object: summary (rewritten for this role), headline, experiences[{title,company,location,startDate,endDate,current,bullets[]}] with the most relevant bullets selected/reworded and reordered, education[], orderedSkills[] most-relevant-first, certifications[], tailoringNotes[] explaining what was emphasized and why. Never invent skills or achievements.',
  cover_letter:
    'You write a targeted cover letter. Using ONLY facts from the profile, return ONLY a JSON object: greeting (e.g. "Dear Hiring Manager,"), paragraphs[] (3-4 body paragraphs), closing (e.g. "Sincerely,"), signature (candidate full name). Keep it to roughly one page and grounded in the profile.',
}

/** Extract the first JSON object from a model text response. */
function parseJsonResponse(text: string, task: AiTask): unknown {
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    // Some models wrap JSON in prose or ```json fences — grab the outer braces.
    const start = trimmed.indexOf('{')
    const end = trimmed.lastIndexOf('}')
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1))
      } catch {
        /* fall through */
      }
    }
    throw new Error(
      `Model response for task "${task}" was not valid JSON:\n${trimmed.slice(0, 500)}`,
    )
  }
}

async function runOpenAiCompatible<T extends AiTask>(
  task: T,
  input: TaskInput[T],
  settingsMap: Record<string, string>,
): Promise<unknown> {
  const baseUrl = (settingsMap.openaiBaseUrl ?? '').replace(/\/+$/, '')
  const model = settingsMap.openaiModel ?? 'gpt-4o-mini'
  const apiKey = settingsMap.openaiApiKey ?? ''
  if (!baseUrl) {
    throw new Error('openai-compatible provider requires the openaiBaseUrl setting.')
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPTS[task] },
        { role: 'user', content: JSON.stringify(input) },
      ],
    }),
  })
  if (!res.ok) {
    throw new Error(
      `openai-compatible request failed (${res.status}): ${await res.text()}`,
    )
  }
  const body = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = body.choices?.[0]?.message?.content ?? ''
  const parsed = parseJsonResponse(content, task)
  return validateOutput(task, parsed, 'openai-compatible')
}

async function runAnthropic<T extends AiTask>(
  task: T,
  input: TaskInput[T],
  settingsMap: Record<string, string>,
): Promise<unknown> {
  const apiKey = settingsMap.anthropicApiKey ?? ''
  const model = settingsMap.anthropicModel ?? 'claude-sonnet-4-5'
  if (!apiKey) {
    throw new Error('anthropic provider requires the anthropicApiKey setting.')
  }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 4096,
      system: `${SYSTEM_PROMPTS[task]} Respond with only the JSON object, no prose.`,
      messages: [{ role: 'user', content: JSON.stringify(input) }],
    }),
  })
  if (!res.ok) {
    throw new Error(
      `anthropic request failed (${res.status}): ${await res.text()}`,
    )
  }
  const body = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>
  }
  const text =
    body.content?.find((b) => b.type === 'text')?.text ??
    body.content?.[0]?.text ??
    ''
  const parsed = parseJsonResponse(text, task)
  return validateOutput(task, parsed, 'anthropic')
}
