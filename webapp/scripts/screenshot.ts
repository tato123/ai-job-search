/*
 * Screenshot script — `bun run screenshot` (runs under tsx/Node; better-sqlite3
 * can't load under Bun's runtime, so this is executed with tsx).
 *
 * Self-contained and re-runnable. It does NOT assume any particular DB state and
 * it owns the dev-server lifecycle so the reset actually takes effect (the dev
 * server caches its SQLite handle in-process, so wiping the file only matters if
 * the server is (re)started against the fresh file — which this script does):
 *
 *   1. Kill anything on PORT (default 3100).
 *   2. Wipe data/app.db* + data/generated + data/uploads for a clean slate.
 *   3. Spawn `vite dev --port PORT` and wait until it serves.
 *   4. Drive the real UI with Playwright (chromium, 1440x900 @2x) through the
 *      full journey and capture every screen into webapp/screenshots/.
 *   5. Always kill the dev server on the way out.
 *
 * Captures (webapp/screenshots/):
 *   01-feed-empty            feed first-run empty state (no profile, no jobs)
 *   02-profile-upload        profile page before any upload
 *   03-profile-extracted     profile form populated after upload + save
 *   04-feed-populated        ranked job feed after "Scan for new jobs"
 *   05-job-detail            Northwind Labs detail with score breakdown
 *   06-generation-progress   mid-generation step checklist (best effort)
 *   07-application-view      generated CV + cover letter PDF previews
 *   08-ats-report            scrolled to the applicant-tracking check card
 *   09-tracker               tracker with 2 applications, varied statuses
 *   10-settings              settings page
 */
import { spawn, execSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import Database from 'better-sqlite3'
import { chromium, type Browser, type Page } from 'playwright'

const PORT = Number(process.env.PORT ?? 3100)
const BASE = `http://localhost:${PORT}`
const ROOT = process.cwd() // webapp/ (npm script runs with cwd = webapp)
const SHOTS = resolve(ROOT, 'screenshots')
const DATA = resolve(ROOT, 'data')
const RESUME = resolve(ROOT, 'fixtures', 'resume', 'sample-resume.pdf')

const VIEWPORT = { width: 1440, height: 900 }

function log(msg: string) {
  console.log(`[screenshot] ${msg}`)
}

// ---------------------------------------------------------------------------
// Server lifecycle
// ---------------------------------------------------------------------------

function killPort(port: number) {
  try {
    execSync(`lsof -ti tcp:${port} | xargs kill -9`, { stdio: 'ignore' })
  } catch {
    /* nothing listening — fine */
  }
}

function wipeState() {
  for (const f of ['app.db', 'app.db-wal', 'app.db-shm']) {
    rmSync(resolve(DATA, f), { force: true })
  }
  rmSync(resolve(DATA, 'generated'), { recursive: true, force: true })
  rmSync(resolve(DATA, 'uploads'), { recursive: true, force: true })
  if (!existsSync(SHOTS)) mkdirSync(SHOTS, { recursive: true })
}

async function waitForServer(timeoutMs = 90_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/`)
      if (res.ok) return
    } catch {
      /* not up yet */
    }
    await sleep(500)
  }
  throw new Error(`dev server did not come up on ${BASE} within ${timeoutMs}ms`)
}

function startServer(): ChildProcess {
  const bin = resolve(ROOT, 'node_modules', '.bin', 'vite')
  const server = spawn(bin, ['dev', '--port', String(PORT)], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stdout?.on('data', (d) => {
    const s = String(d).trim()
    if (s) console.log(`  [vite] ${s.split('\n')[0]}`)
  })
  server.stderr?.on('data', (d) => {
    const s = String(d).trim()
    if (s) console.error(`  [vite:err] ${s.split('\n')[0]}`)
  })
  return server
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function settle(page: Page, ms = 400) {
  await page.evaluate(() => window.scrollTo(0, 0))
  try {
    await page.waitForLoadState('networkidle', { timeout: 10_000 })
  } catch {
    /* long-polling / dev HMR can keep the socket busy; proceed */
  }
  await sleep(ms)
}

async function shot(page: Page, name: string) {
  const path = resolve(SHOTS, `${name}.png`)
  await page.screenshot({ path })
  log(`captured ${name}.png`)
}

/** Read a job id by company name from the freshly-scanned DB (read-only). */
function jobIdByCompany(company: string): number {
  const db = new Database(resolve(DATA, 'app.db'), { readonly: true })
  try {
    const row = db
      .prepare('SELECT id FROM jobs WHERE company = ? LIMIT 1')
      .get(company) as { id: number } | undefined
    if (!row) throw new Error(`no job found for company "${company}"`)
    return row.id
  } finally {
    db.close()
  }
}

// ---------------------------------------------------------------------------
// Journey
// ---------------------------------------------------------------------------

async function run(browser: Browser) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)

  // 01 — feed first-run empty state (fresh DB: no profile, no jobs)
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await page.getByText("Let's find jobs that fit you").waitFor()
  await settle(page)
  await shot(page, '01-feed-empty')

  // 02 — profile page before upload
  await page.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' })
  await page.getByText('Upload your resume').first().waitFor()
  await settle(page)
  await shot(page, '02-profile-upload')

  // 03 — upload the sample resume, save, capture the populated form
  log('uploading sample resume…')
  await page.locator('input[type="file"]').setInputFiles(RESUME)
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('input')).some(
        (el) => (el as HTMLInputElement).value === 'Alex Morgan',
      ),
    undefined,
    { timeout: 30_000 },
  )
  await page.getByRole('button', { name: 'Save profile' }).first().click()
  await page.getByRole('button', { name: 'Saved' }).first().waitFor()
  await settle(page)
  await shot(page, '03-profile-extracted')

  // 04 — scan for jobs, then capture the ranked feed
  log('scanning for jobs…')
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Scan for new jobs' }).first().click()
  // Scan runs ingest + rank; wait for the result banner + job cards.
  await page.getByText(/Added \d+ new job/).waitFor({ timeout: 60_000 })
  await page.getByText('Great fits').first().waitFor()
  await settle(page, 800)
  await shot(page, '04-feed-populated')

  const northwindId = jobIdByCompany('Northwind Labs')
  const brightwaveId = jobIdByCompany('Brightwave')
  log(`job ids — Northwind: ${northwindId}, Brightwave: ${brightwaveId}`)

  // Warm-up generation (absorbs the known cold-server transient) on Brightwave.
  // This also becomes our second tracked application for the tracker screen.
  log('warm-up generation on Brightwave…')
  await warmupGenerate(page, brightwaveId)

  // 05 — Northwind Labs detail with the score breakdown (still ungenerated)
  await page.goto(`${BASE}/jobs/${northwindId}`, {
    waitUntil: 'domcontentloaded',
  })
  await page.getByText('Why this is a match').waitFor()
  await page.getByRole('button', { name: 'Generate application' }).waitFor()
  await settle(page)
  await shot(page, '05-job-detail')

  // 06 — kick off generation and catch the step checklist before it navigates
  log('generating application on Northwind Labs…')
  await page.getByRole('button', { name: 'Generate application' }).click()
  let progressCaptured = false
  try {
    await page.getByText('Building your application').waitFor({ timeout: 8_000 })
    await sleep(500)
    await shot(page, '06-generation-progress')
    progressCaptured = true
  } catch {
    log('generation was too fast to capture progress — skipping 06')
  }
  await page.waitForURL('**/applications/**', { timeout: 90_000 })

  // 07 — application view: PDF previews + ATS report
  await page.getByText('Applicant tracking check').waitFor({ timeout: 30_000 })
  await settle(page)
  // Give the embedded PDF viewers time to actually render their first page.
  await sleep(4_500)
  await page.evaluate(() => window.scrollTo(0, 0))
  await sleep(500)
  await shot(page, '07-application-view')

  // 08 — scroll the ATS card to the top of the viewport so the parseability
  // checks AND the keyword coverage table are both in frame. (A plain
  // scrollIntoViewIfNeeded leaves the card header barely peeking at the bottom
  // edge, framing 08 identically to 07.) settle() resets scroll to 0, so we
  // scroll AFTER it and screenshot without another settle.
  await page.getByText('Applicant tracking check').evaluate((el) => {
    const card = el.closest('.rounded-card') ?? el
    card.scrollIntoView({ block: 'start', behavior: 'instant' })
    // Nudge up so the card's top edge and a little context show, not flush top.
    window.scrollBy(0, -32)
  })
  await sleep(1_200)
  await shot(page, '08-ats-report')

  // 09 — tracker with two applications and varied statuses
  await page.goto(`${BASE}/applications`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('cell', { name: 'Northwind Labs' }).waitFor()
  await setStatus(page, 'Northwind Labs', 'applied')
  await setStatus(page, 'Brightwave', 'interview')
  await page.goto(`${BASE}/applications`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('cell', { name: 'Northwind Labs' }).waitFor()
  await settle(page)
  await shot(page, '09-tracker')

  // 10 — settings
  await page.goto(`${BASE}/settings`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'How jobs are matched' }).waitFor()
  await settle(page)
  await shot(page, '10-settings')

  if (!progressCaptured) {
    log('note: 06-generation-progress was skipped (generation too fast)')
  }

  await context.close()
}

/** Generate on a job, retrying once if the cold-server transient bites. */
async function warmupGenerate(page: Page, jobId: number) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    await page.goto(`${BASE}/jobs/${jobId}`, { waitUntil: 'domcontentloaded' })
    const genBtn = page.getByRole('button', { name: 'Generate application' })
    try {
      await genBtn.waitFor({ timeout: 10_000 })
    } catch {
      // Already generated (e.g. a prior partial run) — nothing to warm up.
      return
    }
    await genBtn.click()
    try {
      await page.waitForURL('**/applications/**', { timeout: 90_000 })
      // Reload once so the app view is fully warm before real captures.
      await page.reload({ waitUntil: 'domcontentloaded' })
      await sleep(1_000)
      return
    } catch (err) {
      if (attempt === 2) throw err
      log('warm-up generation hit the transient — retrying once…')
    }
  }
}

/** Set an application's status via the tracker's inline status select. */
async function setStatus(page: Page, company: string, status: string) {
  const row = page.locator('tr', { hasText: company })
  await row.locator('select[aria-label="Change status"]').selectOption(status)
  await sleep(800)
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  log(`preparing clean state on port ${PORT}…`)
  killPort(PORT)
  wipeState()

  log('starting dev server…')
  const server = startServer()
  let browser: Browser | null = null
  try {
    await waitForServer()
    log('dev server is up')

    // Use the full chromium build (new headless) — its bundled PDF viewer
    // renders the CV/letter iframes; the headless-shell build does not.
    browser = await chromium.launch({ channel: 'chromium' })
    await run(browser)
    log('all screens captured')
  } finally {
    if (browser) await browser.close().catch(() => {})
    server.kill('SIGTERM')
    await sleep(500)
    killPort(PORT)
    log('dev server stopped')
  }
}

main().catch((err) => {
  console.error('\nScreenshot run failed:', err)
  killPort(PORT)
  process.exit(1)
})
