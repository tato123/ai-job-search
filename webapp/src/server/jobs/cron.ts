import cron, { type ScheduledTask } from 'node-cron'
import { getDb } from '~/server/db/db'
import { settings } from '~/server/db/schema'
import { eq } from 'drizzle-orm'
import { runScan } from './scan-core'

/*
 * In-process scheduler (SPEC §1, §4.6). A single node-cron task runs `runScan`
 * on the cadence stored in the `cronSchedule` setting:
 *   'off'    -> no scheduled scan (manual "Scan now" only)
 *   'hourly' -> top of every hour
 *   'daily'  -> once a day at 08:00 local time
 *
 * `startCron()` is idempotent and re-reads the setting each call, so the Settings
 * screen can call it after changing the schedule. It's started lazily the first
 * time the scan module is used (see scan.ts), so importing types never spins up a
 * timer, and scripts like `seed` don't schedule anything.
 */

const CRON_EXPR: Record<string, string | null> = {
  off: null,
  hourly: '0 * * * *',
  daily: '0 8 * * *',
}

let task: ScheduledTask | null = null
let currentSchedule: string | null = null

/** Read the persisted scan schedule ('off' | 'hourly' | 'daily'). */
function readSchedule(): string {
  try {
    const db = getDb()
    const row = db
      .select()
      .from(settings)
      .where(eq(settings.key, 'cronSchedule'))
      .get()
    return row?.value ?? 'off'
  } catch {
    return 'off'
  }
}

/**
 * Ensure the scheduled scan matches the current `cronSchedule` setting. Safe to
 * call repeatedly; it only rebuilds the timer when the schedule actually changed.
 */
export function startCron(): void {
  const schedule = readSchedule()
  if (task && schedule === currentSchedule) return

  if (task) {
    task.stop()
    task = null
  }
  currentSchedule = schedule

  const expr = CRON_EXPR[schedule] ?? null
  if (!expr) return

  task = cron.schedule(expr, () => {
    void runScan().catch((err) => {
      console.error('[cron] scheduled scan failed:', err)
    })
  })
}

/** Stop any scheduled scan (used on teardown / when disabling the schedule). */
export function stopCron(): void {
  if (task) {
    task.stop()
    task = null
  }
  currentSchedule = null
}
