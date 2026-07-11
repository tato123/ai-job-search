/*
 * Seed script — `bun run seed` (runs under tsx/Node; better-sqlite3 can't load
 * under Bun's runtime, so this is executed with tsx).
 *
 * What it does (SPEC §8, ownership moved to feature 2B because it imports the
 * jobs ingest + rank pipeline):
 *   1. Ensure the schema exists.
 *   2. Reset the jobs, job_matches, applications, and scan_runs tables — while
 *      KEEPING the profile and settings rows intact.
 *   3. Ingest the fixture portal (fixtures/jobs/portal-fixture.json).
 *   4. Rank every ingested job through the AI provider (authored fixtures +
 *      deterministic heuristic).
 *   5. Print a summary table of the ranked feed.
 */
import { sql, desc, eq } from 'drizzle-orm'
import {
  getDb,
  ensureSchema,
  DB_PATH,
} from '../src/server/db/db'
import {
  applications,
  jobs,
  jobMatches,
  scanRuns,
  settings,
  profile,
} from '../src/server/db/schema'
import { ingest } from '../src/server/jobs/ingest'
import { rankAll } from '../src/server/jobs/rank'

const VERDICT_LABEL: Record<string, string> = {
  strong: 'Great fit',
  good: 'Good fit',
  moderate: 'Worth a look',
  weak: 'Not a fit',
}

function pad(text: string, width: number): string {
  return text.length >= width ? text.slice(0, width) : text.padEnd(width)
}

function padStart(text: string, width: number): string {
  return text.length >= width ? text : text.padStart(width)
}

async function seed() {
  ensureSchema()
  const db = getDb()

  // 1. Default settings — insert only if missing, so we never clobber the user's
  //    saved provider / schedule (SPEC §8: "keep profile + settings").
  const defaults: Array<{ key: string; value: string }> = [
    { key: 'aiProvider', value: 'fixture' },
    { key: 'cronSchedule', value: 'off' },
  ]
  for (const row of defaults) {
    db.insert(settings).values(row).onConflictDoNothing().run()
  }

  // 2. Reset the job + application data. Order respects foreign keys even if
  //    cascade is off. Profile + settings are left untouched.
  db.delete(applications).run()
  db.delete(jobMatches).run()
  db.delete(jobs).run()
  db.delete(scanRuns).run()

  console.log(`Database: ${DB_PATH}`)
  const hasProfile = db
    .select({ fullName: profile.fullName })
    .from(profile)
    .where(eq(profile.id, 1))
    .get()
  console.log(
    hasProfile?.fullName
      ? `Ranking against saved profile: ${hasProfile.fullName}`
      : 'No saved profile yet — jobs will be ranked with authored fixtures + a neutral heuristic.',
  )
  console.log('Reset jobs, matches, applications, scan history.\n')

  // 3 + 4. Ingest the portal, then rank everything.
  const ingestResult = await ingest()
  const rankResult = await rankAll()

  // 5. Summary table.
  const rows = db
    .select({ job: jobs, match: jobMatches })
    .from(jobMatches)
    .innerJoin(jobs, eq(jobMatches.jobId, jobs.id))
    .orderBy(desc(jobMatches.overall))
    .all()

  const COMPANY_W = 22
  const TITLE_W = 34
  const SCORE_W = 5
  const VERDICT_W = 12

  const header =
    `  ${pad('COMPANY', COMPANY_W)}  ${pad('ROLE', TITLE_W)}  ` +
    `${padStart('FIT', SCORE_W)}  ${pad('VERDICT', VERDICT_W)}`
  const rule = '  ' + '─'.repeat(COMPANY_W + TITLE_W + SCORE_W + VERDICT_W + 6)

  console.log(header)
  console.log(rule)
  for (const { job, match } of rows) {
    console.log(
      `  ${pad(job.company, COMPANY_W)}  ${pad(job.title, TITLE_W)}  ` +
        `${padStart(String(match.overall), SCORE_W)}  ` +
        `${pad(VERDICT_LABEL[match.verdict] ?? match.verdict, VERDICT_W)}`,
    )
  }
  console.log(rule)

  const strong = rows.filter((r) => r.match.verdict === 'strong').length
  const good = rows.filter((r) => r.match.verdict === 'good').length
  const moderate = rows.filter((r) => r.match.verdict === 'moderate').length
  const weak = rows.filter((r) => r.match.verdict === 'weak').length

  console.log(
    `\nIngested ${ingestResult.found} postings · added ${ingestResult.inserted} · ranked ${rankResult.ranked}.`,
  )
  console.log(
    `Fit breakdown: ${strong} great · ${good} good · ${moderate} worth a look · ${weak} not a fit.`,
  )
  console.log('\nSeed complete. Start the app with `bun dev` and open the Job Feed.')

  // Drizzle keeps a WAL handle open; flush so the file is consistent for readers.
  db.run(sql`PRAGMA wal_checkpoint(TRUNCATE)`)
}

seed().catch((err) => {
  console.error('\nSeed failed:', err)
  process.exit(1)
})
