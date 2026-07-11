/*
 * Application generation pipeline (SPEC §6).
 *
 * generateApplication(jobId):
 *   1. runAi('tailor_cv')     -> structured, tailored CV JSON
 *   2. runAi('cover_letter')  -> structured cover-letter JSON
 *   3. render both through the HTML templates
 *   4. render each to PDF via Playwright
 *   5. run the ATS scan on the CV PDF
 *   6. persist an applications row (status 'draft') + set the match to 'generated'
 *
 * Artifacts are written under data/generated/<appId>/:
 *   cv.html, cv.pdf, letter.html, letter.pdf
 *
 * This module is server-only (filesystem, Playwright, DB, runAi).
 */

import { resolve } from 'node:path'
import { writeFile, mkdir } from 'node:fs/promises'
import { eq } from 'drizzle-orm'
import { getDb } from '~/server/db/db'
import {
  profile as profileTable,
  jobs as jobsTable,
  jobMatches as jobMatchesTable,
  applications as applicationsTable,
  type Job,
  type Profile,
} from '~/server/db/schema'
import { runAi } from '~/server/ai/provider'
import type { StructuredProfile, JobPosting } from '~/server/ai/tasks'
import { renderCvHtml, type CvTemplateData } from '~/server/generate/templates/cv'
import {
  renderLetterHtml,
  type LetterTemplateData,
} from '~/server/generate/templates/letter'
import { renderPdfToFile } from '~/server/pdf/render'
import { scanCv } from '~/server/ats/scan'

/** Root directory for generated per-application artifacts. */
export const GENERATED_DIR = resolve(process.cwd(), 'data', 'generated')

/** Directory holding one application's files. */
export function appDir(appId: number): string {
  return resolve(GENERATED_DIR, String(appId))
}

// ---------------------------------------------------------------------------
// Row -> AI-input mapping
// ---------------------------------------------------------------------------

/** Build the structured profile the AI tasks expect from the DB profile row. */
function toStructuredProfile(row: Profile): StructuredProfile {
  if (!row.fullName || !row.email) {
    throw new Error(
      'Your profile is missing a name or email. Add your resume on the Profile page first.',
    )
  }
  return {
    fullName: row.fullName,
    email: row.email,
    phone: row.phone ?? '',
    location: row.location ?? '',
    headline: row.headline ?? '',
    summary: row.summary ?? '',
    links: row.links ?? [],
    constraints: row.constraints ?? {
      locations: [],
      dealBreakers: [],
      targets: [],
    },
    experiences: row.experiences ?? [],
    education: row.education ?? [],
    skills: row.skills ?? { primary: [], secondary: [] },
    certifications: row.certifications ?? [],
  }
}

/** Build the lightweight job posting the AI tasks expect from the jobs row. */
function toJobPosting(row: Job): JobPosting {
  return {
    id: row.id,
    title: row.title,
    company: row.company,
    location: row.location ?? '',
    remote: row.remote ?? undefined,
    salary: row.salary ?? undefined,
    description: row.description ?? '',
    url: row.url ?? undefined,
    postedAt: row.postedAt ?? undefined,
    deadline: row.deadline ?? undefined,
  }
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

export interface GenerateResult {
  appId: number
}

/**
 * Generate (or return the existing) application for a job.
 * If an application already exists for the job, its id is returned unchanged.
 */
export async function generateApplication(
  jobId: number,
): Promise<GenerateResult> {
  const db = getDb()

  // Short-circuit if an application already exists for this job.
  const existing = db
    .select({ id: applicationsTable.id })
    .from(applicationsTable)
    .where(eq(applicationsTable.jobId, jobId))
    .all()
  if (existing.length > 0) {
    return { appId: existing[0].id }
  }

  const jobRow = db
    .select()
    .from(jobsTable)
    .where(eq(jobsTable.id, jobId))
    .get()
  if (!jobRow) throw new Error(`Job ${jobId} was not found.`)

  const profileRow = db
    .select()
    .from(profileTable)
    .where(eq(profileTable.id, 1))
    .get()
  if (!profileRow) {
    throw new Error(
      'No profile found. Upload your resume on the Profile page before generating an application.',
    )
  }

  const profile = toStructuredProfile(profileRow)
  const job = toJobPosting(jobRow)

  // 1 + 2. AI tailoring (sequential: CV, then letter). ---------------------
  const cv = await runAi('tailor_cv', { profile, job })
  const letter = await runAi('cover_letter', { profile, job })

  // Insert a draft row first so we have a stable appId for the artifact dir.
  const inserted = db
    .insert(applicationsTable)
    .values({
      jobId,
      status: 'draft',
      tailoringNotes: cv.tailoringNotes ?? [],
    })
    .returning({ id: applicationsTable.id })
    .get()
  const appId = inserted.id

  const dir = appDir(appId)
  await mkdir(dir, { recursive: true })

  // 3. Render HTML. --------------------------------------------------------
  const cvData: CvTemplateData = {
    fullName: profile.fullName,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    headline: cv.headline || profile.headline,
    links: profile.links,
    summary: cv.summary,
    experiences: cv.experiences,
    education: cv.education?.length ? cv.education : profile.education,
    skills: cv.orderedSkills?.length
      ? cv.orderedSkills
      : [...profile.skills.primary, ...profile.skills.secondary],
    certifications: cv.certifications?.length
      ? cv.certifications
      : profile.certifications,
  }
  const cvHtml = renderCvHtml(cvData)

  const letterData: LetterTemplateData = {
    fullName: profile.fullName,
    email: profile.email,
    phone: profile.phone,
    location: profile.location,
    company: job.company,
    jobTitle: job.title,
    jobLocation: job.location,
    greeting: letter.greeting,
    paragraphs: letter.paragraphs,
    closing: letter.closing,
    signature: letter.signature,
  }
  const letterHtml = renderLetterHtml(letterData)

  const cvHtmlPath = resolve(dir, 'cv.html')
  const letterHtmlPath = resolve(dir, 'letter.html')
  const cvPdfPath = resolve(dir, 'cv.pdf')
  const letterPdfPath = resolve(dir, 'letter.pdf')

  await writeFile(cvHtmlPath, cvHtml, 'utf8')
  await writeFile(letterHtmlPath, letterHtml, 'utf8')

  // 4. Render PDFs. --------------------------------------------------------
  await renderPdfToFile(cvHtml, cvPdfPath)
  await renderPdfToFile(letterHtml, letterPdfPath)

  // 5. ATS scan on the CV PDF. ---------------------------------------------
  const atsReport = await scanCv({
    pdfPath: cvPdfPath,
    postingText: `${job.title}\n${job.description}`,
    company: job.company,
    fullName: profile.fullName,
    email: profile.email,
    phone: profile.phone,
  })

  // 6. Persist paths + report; flip the match to 'generated'. --------------
  db.update(applicationsTable)
    .set({
      cvHtmlPath,
      cvPdfPath,
      letterHtmlPath,
      letterPdfPath,
      atsReport,
      tailoringNotes: cv.tailoringNotes ?? [],
      updatedAt: new Date().toISOString(),
    })
    .where(eq(applicationsTable.id, appId))
    .run()

  db.update(jobMatchesTable)
    .set({ status: 'generated' })
    .where(eq(jobMatchesTable.jobId, jobId))
    .run()

  return { appId }
}
