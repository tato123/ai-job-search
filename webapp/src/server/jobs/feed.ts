import { createServerFn } from '@tanstack/react-start'
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '~/server/db/db'
import {
  applications,
  jobs,
  jobMatches,
  profile,
  scanRuns,
  type MatchScores,
  type MatchStatus,
  type MatchVerdict,
} from '~/server/db/schema'

/*
 * Read + mutation server functions for the Job Feed (SPEC §4.1).
 *
 * `getFeedData` returns everything the feed needs in one call: ranked job cards
 * (job + its match, sorted by score), header stats, whether a profile exists yet
 * (to drive the first-run empty state), and the last scan summary. Mutations
 * (`shortlistJob`, `dismissJob`) flip a match's status.
 */

/** A single job card: the posting joined with its match result. */
export interface FeedJob {
  jobId: number
  title: string
  company: string
  location: string | null
  remote: boolean
  salary: string | null
  url: string | null
  postedAt: string | null
  deadline: string | null
  overall: number
  verdict: MatchVerdict
  scores: MatchScores | null
  strengths: string[]
  gaps: string[]
  status: MatchStatus
}

export interface FeedStats {
  /** Jobs still awaiting triage (status 'new'). */
  newJobs: number
  /** Strong matches ("Great fit"). */
  strongFits: number
  /** Applications actively in flight (not rejected / no-response). */
  inFlight: number
  /** Total ranked jobs on the feed. */
  total: number
}

export interface LastScan {
  finishedAt: string | null
  found: number
  added: number
}

export interface FeedData {
  jobs: FeedJob[]
  stats: FeedStats
  /** Whether a profile has been saved — false shows the "upload resume" state. */
  hasProfile: boolean
  lastScan: LastScan | null
}

const CLOSED_APP_STATUSES = ['rejected', 'no_response']

/** Load the full feed payload. */
export const getFeedData = createServerFn({ method: 'GET' }).handler(
  async (): Promise<FeedData> => {
    // Keep the scheduler in sync on first server touch. Idempotent + lazy.
    // Dynamic import so node-cron / the DB never enter the client bundle.
    await import('./cron').then((m) => m.startCron())

    const db = getDb()

    const rows = db
      .select({ job: jobs, match: jobMatches })
      .from(jobMatches)
      .innerJoin(jobs, eq(jobMatches.jobId, jobs.id))
      .orderBy(desc(jobMatches.overall))
      .all()

    const feedJobs: FeedJob[] = rows.map(({ job, match }) => ({
      jobId: job.id,
      title: job.title,
      company: job.company,
      location: job.location,
      remote: job.remote ?? false,
      salary: job.salary,
      url: job.url,
      postedAt: job.postedAt,
      deadline: job.deadline,
      overall: match.overall,
      verdict: match.verdict,
      scores: match.scores,
      strengths: match.strengths ?? [],
      gaps: match.gaps ?? [],
      status: match.status,
    }))

    const newJobs = feedJobs.filter((j) => j.status === 'new').length
    const strongFits = feedJobs.filter((j) => j.verdict === 'strong').length

    const appRows = db
      .select({ status: applications.status })
      .from(applications)
      .all()
    const inFlight = appRows.filter(
      (a) => !CLOSED_APP_STATUSES.includes(a.status),
    ).length

    const profileRow = db
      .select({ id: profile.id, fullName: profile.fullName })
      .from(profile)
      .where(eq(profile.id, 1))
      .get()
    const hasProfile = Boolean(profileRow && profileRow.fullName)

    const lastRun = db
      .select()
      .from(scanRuns)
      .orderBy(desc(scanRuns.id))
      .get()
    const lastScan: LastScan | null = lastRun
      ? {
          finishedAt: lastRun.finishedAt,
          found: lastRun.found,
          added: lastRun.new,
        }
      : null

    return {
      jobs: feedJobs,
      stats: { newJobs, strongFits, inFlight, total: feedJobs.length },
      hasProfile,
      lastScan,
    }
  },
)

const setStatusInput = z.object({
  jobId: z.number(),
  status: z.enum(['new', 'shortlisted', 'dismissed']),
})

/** Update a match's triage status (shortlist / dismiss / restore to new). */
export const setMatchStatus = createServerFn({ method: 'POST' })
  .validator((input: z.infer<typeof setStatusInput>) => setStatusInput.parse(input))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const db = getDb()
    db.update(jobMatches)
      .set({ status: data.status })
      .where(eq(jobMatches.jobId, data.jobId))
      .run()
    return { ok: true }
  })
