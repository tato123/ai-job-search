/*
 * Server functions for the job-detail and application screens (SPEC §4.3/§4.4).
 *
 * These are the only server entry points the two routes call. Defining them
 * here (rather than in the route files) keeps the DB / Playwright / filesystem
 * imports on the server: the route components import the generated RPC callers,
 * never the handler bodies.
 */

import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { getDb } from '~/server/db/db'
import {
  jobs as jobsTable,
  jobMatches as jobMatchesTable,
  applications as applicationsTable,
} from '~/server/db/schema'
import type {
  MatchScores,
  MatchVerdict,
  MatchStatus,
  ApplicationStatus,
  AtsReport,
} from '~/server/db/schema'

// ---------------------------------------------------------------------------
// Serializable shapes returned to the client
// ---------------------------------------------------------------------------

export interface JobDetailJob {
  id: number
  title: string
  company: string
  location: string | null
  remote: boolean | null
  salary: string | null
  description: string | null
  url: string | null
  postedAt: string | null
  deadline: string | null
}

export interface JobDetailMatch {
  scores: MatchScores | null
  overall: number
  verdict: MatchVerdict
  strengths: string[]
  gaps: string[]
  status: MatchStatus
}

export interface JobDetailData {
  job: JobDetailJob | null
  match: JobDetailMatch | null
  applicationId: number | null
}

export interface ApplicationFilePresence {
  cvPdf: boolean
  cvHtml: boolean
  letterPdf: boolean
  letterHtml: boolean
}

export interface ApplicationDetailData {
  application: {
    id: number
    status: ApplicationStatus
    tailoringNotes: string[]
    atsReport: AtsReport | null
    notes: string | null
    createdAt: string
    updatedAt: string
  } | null
  job: {
    id: number
    title: string
    company: string
    location: string | null
  } | null
  files: ApplicationFilePresence
}

// ---------------------------------------------------------------------------
// Job detail
// ---------------------------------------------------------------------------

export const getJobDetail = createServerFn({ method: 'GET' })
  .validator((data: { jobId: number }) => data)
  .handler(async ({ data }): Promise<JobDetailData> => {
    const db = getDb()
    const jobRow = db
      .select()
      .from(jobsTable)
      .where(eq(jobsTable.id, data.jobId))
      .get()
    if (!jobRow) return { job: null, match: null, applicationId: null }

    const matchRow = db
      .select()
      .from(jobMatchesTable)
      .where(eq(jobMatchesTable.jobId, data.jobId))
      .get()

    const appRow = db
      .select({ id: applicationsTable.id })
      .from(applicationsTable)
      .where(eq(applicationsTable.jobId, data.jobId))
      .get()

    return {
      job: {
        id: jobRow.id,
        title: jobRow.title,
        company: jobRow.company,
        location: jobRow.location,
        remote: jobRow.remote,
        salary: jobRow.salary,
        description: jobRow.description,
        url: jobRow.url,
        postedAt: jobRow.postedAt,
        deadline: jobRow.deadline,
      },
      match: matchRow
        ? {
            scores: matchRow.scores,
            overall: matchRow.overall,
            verdict: matchRow.verdict,
            strengths: matchRow.strengths ?? [],
            gaps: matchRow.gaps ?? [],
            status: matchRow.status,
          }
        : null,
      applicationId: appRow?.id ?? null,
    }
  })

// ---------------------------------------------------------------------------
// Generate application (runs the full pipeline)
// ---------------------------------------------------------------------------

export const generateApp = createServerFn({ method: 'POST' })
  .validator((data: { jobId: number }) => data)
  .handler(async ({ data }): Promise<{ appId: number }> => {
    // Dynamic import keeps the Playwright/PDF pipeline out of any client graph.
    const { generateApplication } = await import('~/server/generate/pipeline')
    const result = await generateApplication(data.jobId)
    return { appId: result.appId }
  })

// ---------------------------------------------------------------------------
// Application detail
// ---------------------------------------------------------------------------

export const getApplication = createServerFn({ method: 'GET' })
  .validator((data: { appId: number }) => data)
  .handler(async ({ data }): Promise<ApplicationDetailData> => {
    const db = getDb()
    const appRow = db
      .select()
      .from(applicationsTable)
      .where(eq(applicationsTable.id, data.appId))
      .get()
    if (!appRow) return { application: null, job: null, files: emptyFiles() }

    const jobRow = db
      .select()
      .from(jobsTable)
      .where(eq(jobsTable.id, appRow.jobId))
      .get()

    return {
      application: {
        id: appRow.id,
        status: appRow.status,
        tailoringNotes: appRow.tailoringNotes ?? [],
        atsReport: appRow.atsReport,
        notes: appRow.notes,
        createdAt: appRow.createdAt,
        updatedAt: appRow.updatedAt,
      },
      job: jobRow
        ? {
            id: jobRow.id,
            title: jobRow.title,
            company: jobRow.company,
            location: jobRow.location,
          }
        : null,
      files: {
        cvPdf: !!appRow.cvPdfPath,
        cvHtml: !!appRow.cvHtmlPath,
        letterPdf: !!appRow.letterPdfPath,
        letterHtml: !!appRow.letterHtmlPath,
      },
    }
  })

function emptyFiles(): ApplicationFilePresence {
  return { cvPdf: false, cvHtml: false, letterPdf: false, letterHtml: false }
}

// ---------------------------------------------------------------------------
// Mark as applied
// ---------------------------------------------------------------------------

export const markApplied = createServerFn({ method: 'POST' })
  .validator((data: { appId: number }) => data)
  .handler(async ({ data }): Promise<{ status: ApplicationStatus }> => {
    const db = getDb()
    const now = new Date().toISOString()
    const row = db
      .select({ jobId: applicationsTable.jobId })
      .from(applicationsTable)
      .where(eq(applicationsTable.id, data.appId))
      .get()
    db.update(applicationsTable)
      .set({ status: 'applied', updatedAt: now })
      .where(eq(applicationsTable.id, data.appId))
      .run()
    if (row) {
      db.update(jobMatchesTable)
        .set({ status: 'applied' })
        .where(eq(jobMatchesTable.jobId, row.jobId))
        .run()
    }
    return { status: 'applied' }
  })
