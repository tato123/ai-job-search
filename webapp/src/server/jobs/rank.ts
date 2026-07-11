import { eq, isNull, inArray } from 'drizzle-orm'
import { getDb } from '~/server/db/db'
import { jobs, jobMatches, profile, type Job } from '~/server/db/schema'
import { runAi } from '~/server/ai/provider'
import { profileSchema, type JobPosting, type StructuredProfile } from '~/server/ai/tasks'

/*
 * Ranking pipeline (SPEC §2 "rank", §5).
 *
 * For each job without a job_matches row, call runAi('rank_job', { profile, job }).
 * The fixture provider resolves an authored fixture keyed by slugify(company-title)
 * when one exists (see fixtures/ai/rank_job/*), and otherwise falls back to the
 * deterministic keyword-overlap heuristic — so every job gets an honest score.
 * Results are upserted into job_matches (unique per jobId).
 */

export interface RankResult {
  /** How many jobs were ranked in this pass. */
  ranked: number
}

/**
 * Read the single-row profile and coerce it into the structured shape the AI
 * tasks expect. If no profile has been saved yet (first run), returns a valid,
 * empty profile so ranking still works — authored fixtures don't depend on it,
 * and the heuristic degrades gracefully to a neutral score.
 */
export function profileForRanking(): StructuredProfile {
  const db = getDb()
  const row = db.select().from(profile).where(eq(profile.id, 1)).get()
  return profileSchema.parse({
    fullName: row?.fullName ?? '',
    email: row?.email ?? '',
    phone: row?.phone ?? '',
    location: row?.location ?? '',
    headline: row?.headline ?? '',
    summary: row?.summary ?? '',
    links: row?.links ?? [],
    constraints: row?.constraints ?? {
      locations: [],
      dealBreakers: [],
      targets: [],
    },
    experiences: row?.experiences ?? [],
    education: row?.education ?? [],
    skills: row?.skills ?? { primary: [], secondary: [] },
    certifications: row?.certifications ?? [],
  })
}

/** Map a persisted job row to the lightweight posting shape the AI tasks take. */
export function toJobPosting(job: Job): JobPosting {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location ?? '',
    remote: job.remote ?? undefined,
    salary: job.salary ?? undefined,
    description: job.description ?? '',
    url: job.url ?? undefined,
    postedAt: job.postedAt ?? undefined,
    deadline: job.deadline ?? undefined,
  }
}

/** Persist a single rank result, upserting on the unique jobId. */
async function rankOne(
  candidate: StructuredProfile,
  job: Job,
): Promise<void> {
  const db = getDb()
  const result = await runAi('rank_job', {
    profile: candidate,
    job: toJobPosting(job),
  })

  db.insert(jobMatches)
    .values({
      jobId: job.id,
      scores: result.scores,
      overall: result.overall,
      verdict: result.verdict,
      strengths: result.strengths,
      gaps: result.gaps,
    })
    .onConflictDoUpdate({
      target: jobMatches.jobId,
      set: {
        scores: result.scores,
        overall: result.overall,
        verdict: result.verdict,
        strengths: result.strengths,
        gaps: result.gaps,
        rankedAt: new Date().toISOString(),
      },
    })
    .run()
}

/**
 * Rank every job that doesn't yet have a match. Pass explicit ids (e.g. the ones
 * ingest just inserted) to restrict the pass; omit to rank all unranked jobs.
 */
export async function rankAll(onlyJobIds?: number[]): Promise<RankResult> {
  const db = getDb()
  const candidate = profileForRanking()

  let toRank: Job[]
  if (onlyJobIds && onlyJobIds.length > 0) {
    toRank = db.select().from(jobs).where(inArray(jobs.id, onlyJobIds)).all()
  } else {
    // Left join to matches; keep only jobs with no match row yet.
    const rows = db
      .select({ job: jobs })
      .from(jobs)
      .leftJoin(jobMatches, eq(jobMatches.jobId, jobs.id))
      .where(isNull(jobMatches.id))
      .all()
    toRank = rows.map((r) => r.job)
  }

  for (const job of toRank) {
    await rankOne(candidate, job)
  }

  return { ranked: toRank.length }
}
