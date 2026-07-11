import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/*
 * Portal adapter layer (SPEC §2, "portal adapter interface + fixture adapter").
 *
 * A PortalAdapter is any source of job postings — a job board, a scraper, or the
 * on-disk fixture "portal" used for this local build. Each adapter returns a list
 * of RawJob records; the ingest pipeline (ingest.ts) normalizes, de-duplicates,
 * and persists them. Adding a real portal later is just implementing this
 * interface and registering it in `adapters`.
 */

/** A single posting as returned by an adapter, before normalization/persistence. */
export interface RawJob {
  /** Stable id from the source portal (used only for traceability, not dedup). */
  externalId?: string
  url?: string
  title: string
  company: string
  location?: string
  remote?: boolean
  salary?: string
  description: string
  /** ISO date (YYYY-MM-DD) the posting went live. */
  postedAt?: string
  /** ISO date (YYYY-MM-DD) applications close, when the portal advertises one. */
  deadline?: string
}

export interface PortalAdapter {
  /** Stable machine id, stored on the job row as `source`. */
  id: string
  /** Human-friendly name for logs / UI. */
  name: string
  /** Fetch the current set of postings from this portal. */
  fetchJobs(): Promise<RawJob[]>
}

/** Absolute path to the fixture portal file. */
const FIXTURE_PATH = resolve(
  process.cwd(),
  'fixtures',
  'jobs',
  'portal-fixture.json',
)

/**
 * The fixture "portal" — reads a curated JSON file of postings from disk. This is
 * the tested source for the local build; it stands in for a live job board and
 * lets `scan now` / `seed` behave exactly as they would against a real adapter.
 */
export const fixtureAdapter: PortalAdapter = {
  id: 'portal-fixture',
  name: 'Sample job portal',
  async fetchJobs(): Promise<RawJob[]> {
    let raw: string
    try {
      raw = readFileSync(FIXTURE_PATH, 'utf8')
    } catch (err) {
      throw new Error(
        `Could not read job portal fixture at ${FIXTURE_PATH}: ${String(err)}`,
      )
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch (err) {
      throw new Error(`Job portal fixture is not valid JSON: ${String(err)}`)
    }
    if (!Array.isArray(parsed)) {
      throw new Error('Job portal fixture must be a JSON array of postings.')
    }
    return parsed as RawJob[]
  },
}

/**
 * The active set of portal adapters. Ingest fans out across all of these. For
 * this build there's a single fixture adapter; real portals slot in here.
 */
export const adapters: PortalAdapter[] = [fixtureAdapter]
