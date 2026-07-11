import { createServerFn } from '@tanstack/react-start'
import { getDb, getSqlite } from '~/server/db/db'
import {
  settings,
  applications,
  jobMatches,
  jobs,
  scanRuns,
} from '~/server/db/schema'

/*
 * Settings data access (SPEC §4.6).
 *
 * Settings are stored as free key/value rows; this module gives them a typed
 * surface so the UI (and the AI provider layer) can read/write named keys
 * without hand-rolling SQL. It also owns the "danger zone" reset that clears
 * jobs + applications while preserving the profile and settings.
 */

// ---------------------------------------------------------------------------
// Typed settings surface
// ---------------------------------------------------------------------------

/** Provider selector (mirrors server/ai/provider.ts). */
export type AiProviderMode = 'fixture' | 'openai-compatible' | 'anthropic'

/** Scan schedule presets (persisted to the `cronSchedule` key). */
export type CronSchedule = 'off' | 'hourly' | 'daily'

/** All settings keys the app reads/writes, with their string values. */
export interface AppSettings {
  aiProvider: AiProviderMode
  cronSchedule: CronSchedule
  openaiBaseUrl: string
  openaiModel: string
  openaiApiKey: string
  anthropicApiKey: string
  anthropicModel: string
}

export type SettingKey = keyof AppSettings

/** Defaults used when a key has never been written. */
export const SETTING_DEFAULTS: AppSettings = {
  aiProvider: 'fixture',
  cronSchedule: 'off',
  openaiBaseUrl: '',
  openaiModel: '',
  openaiApiKey: '',
  anthropicApiKey: '',
  anthropicModel: '',
}

const SETTING_KEYS = Object.keys(SETTING_DEFAULTS) as SettingKey[]

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

/** Load the full, typed settings object (defaults filled in for unset keys). */
export const getSettings = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AppSettings> => {
    const db = getDb()
    const rows = db.select().from(settings).all()
    const map: Record<string, string> = {}
    for (const row of rows) {
      if (row.value != null) map[row.key] = row.value
    }

    const result: Record<SettingKey, string> = { ...SETTING_DEFAULTS }
    for (const key of SETTING_KEYS) {
      if (map[key] != null) result[key] = map[key]
    }
    // Values are stored as strings; the typed shape is a read convenience only.
    return result as AppSettings
  },
)

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

/** Upsert a partial set of settings. Only known keys are persisted. */
export const saveSettings = createServerFn({ method: 'POST' })
  .validator((data: Partial<Record<SettingKey, string>>) => data)
  .handler(async ({ data }): Promise<AppSettings> => {
    const db = getDb()
    for (const key of SETTING_KEYS) {
      const value = data[key]
      if (value === undefined) continue
      db.insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value } })
        .run()
    }
    return getSettings()
  })

// ---------------------------------------------------------------------------
// Danger zone
// ---------------------------------------------------------------------------

/**
 * Clear all job + application data while keeping the profile and settings.
 * Deletes applications, job matches, scan runs and jobs. Run in a transaction
 * so a partial failure never leaves the DB half-wiped.
 */
export const clearJobsAndApplications = createServerFn({ method: 'POST' }).handler(
  async (): Promise<{ ok: true }> => {
    const db = getDb()
    const sqlite = getSqlite()
    const wipe = sqlite.transaction(() => {
      // Children first (FK safety), then the parent jobs table.
      db.delete(applications).run()
      db.delete(jobMatches).run()
      db.delete(scanRuns).run()
      db.delete(jobs).run()
    })
    wipe()
    return { ok: true }
  },
)
