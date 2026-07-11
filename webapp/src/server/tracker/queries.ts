import { createServerFn } from '@tanstack/react-start'
import { desc, eq } from 'drizzle-orm'
import { getDb } from '~/server/db/db'
import { applications, jobs } from '~/server/db/schema'
import type { ApplicationStatus } from '~/server/db/schema'

/*
 * Tracker data access (SPEC §4.5).
 *
 * The tracker lists every generated application joined to its job so the table
 * can show company + role alongside status, dates and notes. Status and notes
 * are editable inline, so we expose focused update server functions that also
 * bump `updatedAt` (surfaced as "Last update" in the UI).
 */

/** One row of the tracker table: an application plus its job's company/title. */
export interface TrackerRow {
  id: number
  jobId: number
  company: string
  title: string
  location: string | null
  status: ApplicationStatus
  notes: string | null
  createdAt: string
  updatedAt: string
}

const APPLICATION_STATUS_VALUES: ApplicationStatus[] = [
  'draft',
  'downloaded',
  'applied',
  'interview',
  'offer',
  'rejected',
  'no_response',
]

function assertStatus(value: string): ApplicationStatus {
  if ((APPLICATION_STATUS_VALUES as string[]).includes(value)) {
    return value as ApplicationStatus
  }
  throw new Error(`Unknown application status: ${value}`)
}

/** List all applications (newest activity first), joined with their job. */
export const listApplications = createServerFn({ method: 'GET' }).handler(
  async (): Promise<TrackerRow[]> => {
    const db = getDb()
    const rows = db
      .select({
        id: applications.id,
        jobId: applications.jobId,
        company: jobs.company,
        title: jobs.title,
        location: jobs.location,
        status: applications.status,
        notes: applications.notes,
        createdAt: applications.createdAt,
        updatedAt: applications.updatedAt,
      })
      .from(applications)
      .innerJoin(jobs, eq(applications.jobId, jobs.id))
      .orderBy(desc(applications.updatedAt))
      .all()

    return rows as TrackerRow[]
  },
)

/** Update the status pill for a single application. Bumps `updatedAt`. */
export const updateApplicationStatus = createServerFn({ method: 'POST' })
  .validator((data: { id: number; status: ApplicationStatus }) => data)
  .handler(async ({ data }): Promise<TrackerRow> => {
    const status = assertStatus(data.status)
    const db = getDb()
    // Use ISO timestamps everywhere (matches markApplied + the generation
    // pipeline) so `updatedAt` sorts consistently in the tracker. Mixing ISO
    // with SQLite's CURRENT_TIMESTAMP space format breaks the text ordering.
    db.update(applications)
      .set({ status, updatedAt: new Date().toISOString() })
      .where(eq(applications.id, data.id))
      .run()
    return readRow(data.id)
  })

/** Update the free-text notes for a single application. Bumps `updatedAt`. */
export const updateApplicationNotes = createServerFn({ method: 'POST' })
  .validator((data: { id: number; notes: string }) => data)
  .handler(async ({ data }): Promise<TrackerRow> => {
    const db = getDb()
    const trimmed = data.notes.trim()
    db.update(applications)
      .set({
        notes: trimmed.length > 0 ? trimmed : null,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(applications.id, data.id))
      .run()
    return readRow(data.id)
  })

/** Re-read a single tracker row after a mutation. */
function readRow(id: number): TrackerRow {
  const db = getDb()
  const row = db
    .select({
      id: applications.id,
      jobId: applications.jobId,
      company: jobs.company,
      title: jobs.title,
      location: jobs.location,
      status: applications.status,
      notes: applications.notes,
      createdAt: applications.createdAt,
      updatedAt: applications.updatedAt,
    })
    .from(applications)
    .innerJoin(jobs, eq(applications.jobId, jobs.id))
    .where(eq(applications.id, id))
    .get()

  if (!row) throw new Error(`Application ${id} not found`)
  return row as TrackerRow
}
