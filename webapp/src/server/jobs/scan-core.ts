import { eq } from 'drizzle-orm'
import { getDb } from '~/server/db/db'
import { jobMatches } from '~/server/db/schema'
import { ingest } from './ingest'
import { rankAll } from './rank'

/*
 * Scan implementation (SPEC §4.1 "Scan now", §2 scan) — SERVER ONLY.
 *
 * This module statically imports the DB, ingest and rank pipelines (all
 * server-only, native better-sqlite3 included). It must never be imported by a
 * client-reachable module: the serverFn wrapper in `scan.ts` dynamic-imports it
 * inside its handler, and `cron.ts` (itself only reached via dynamic import)
 * imports it directly. Keeping the heavy imports here — rather than alongside the
 * `scanNow` serverFn — keeps better-sqlite3 out of the browser bundle.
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
  // Dynamic import so node-cron never enters the client bundle.
  await import('./cron').then((m) => m.startCron())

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
