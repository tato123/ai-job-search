import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { getDb } from '~/server/db/db'
import { jobMatches } from '~/server/db/schema'
import { ingest } from './ingest'
import { rankAll } from './rank'
import { startCron } from './cron'

/*
 * Scan orchestration (SPEC §4.1 "Scan now", §2 scan).
 *
 * A scan = ingest (pull new postings from the portal adapters) + rank (score any
 * unranked jobs). `runScan` is the plain implementation used by the scheduler and
 * the seed script; `scanNow` is the server function the Job Feed button calls.
 */

export interface ScanCounts {
  /** Postings seen across all portals this scan. */
  found: number
  /** Brand-new postings added to the feed. */
  added: number
  /** Jobs scored (freshly ingested + any previously unranked). */
  ranked: number
  /** How many of the current matches are strong ("Great fit"). */
  strongFits: number
}

/** Count matches currently marked as a strong fit. */
function countStrongFits(): number {
  const db = getDb()
  const rows = db
    .select({ id: jobMatches.id })
    .from(jobMatches)
    .where(eq(jobMatches.verdict, 'strong'))
    .all()
  return rows.length
}

/**
 * Run one full scan: ingest then rank. Ranks the freshly ingested jobs plus any
 * older jobs that were never ranked (e.g. ingested while ranking failed). Returns
 * user-facing counts for the "Scan now" result notice.
 */
export async function runScan(): Promise<ScanCounts> {
  // Make sure the scheduler reflects the current setting. Lazy + idempotent.
  startCron()

  const { found, inserted } = await ingest()

  // Rank the freshly ingested jobs plus any previously unranked stragglers.
  const { ranked } = await rankAll()

  return {
    found,
    added: inserted,
    ranked,
    strongFits: countStrongFits(),
  }
}

/** Server function powering the Job Feed "Scan now" button. */
export const scanNow = createServerFn({ method: 'POST' }).handler(
  async (): Promise<ScanCounts> => {
    return runScan()
  },
)
