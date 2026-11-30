import { sql } from 'drizzle-orm'
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core'

/*
 * Database schema (SPEC §3). FROZEN after Phase 1 — Phase 2 agents must not modify.
 *
 * JSON columns use `text({ mode: 'json' }).$type<...>()` so drizzle serializes and
 * types them for us. The shared JSON shapes are exported below for reuse across the
 * server + fixtures.
 */

// ---------------------------------------------------------------------------
// Shared JSON shapes
// ---------------------------------------------------------------------------

export interface ProfileLink {
  label: string
  url: string
}

export interface ProfileConstraints {
  locations: string[]
  dealBreakers: string[]
  targets: string[]
}

export interface ProfileExperience {
  title: string
  company: string
  location?: string
  startDate?: string
  endDate?: string // omitted / "Present" for current roles
  current?: boolean
  bullets: string[]
}

export interface ProfileEducation {
  degree: string
  field?: string
  institution: string
  startYear?: string
  endYear?: string
  details?: string
}

export interface ProfileSkills {
  primary: string[]
  secondary: string[]
}

export interface ProfileCertification {
  name: string
  hours?: number
  completed?: string
}

export interface MatchScores {
  technical: number
  experience: number
  logistics: number
  career: number
}

export type MatchVerdict = 'strong' | 'good' | 'moderate' | 'weak'
export type MatchStatus =
  | 'new'
  | 'shortlisted'
  | 'dismissed'
  | 'generated'
  | 'applied'

export type ApplicationStatus =
  | 'draft'
  | 'downloaded'
  | 'applied'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'no_response'

/** Result of an ATS scan on a generated CV PDF (see SPEC §6). */
export interface AtsKeyword {
  term: string
  inPosting: boolean
  inCv: boolean
  covered: boolean
}

export interface AtsCheck {
  id: string
  label: string
  passed: boolean
  detail?: string
}

export interface AtsReport {
  passed: boolean
  checks: AtsCheck[]
  contact: { emailPresent: boolean; phonePresent: boolean }
  keywords: AtsKeyword[]
  extractedChars: number
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/** Single-row candidate profile (id is always 1). */
export const profile = sqliteTable('profile', {
  id: integer('id').primaryKey(), // always 1
  fullName: text('full_name'),
  email: text('email'),
  phone: text('phone'),
  location: text('location'),
  headline: text('headline'),
  summary: text('summary'),
  links: text('links', { mode: 'json' }).$type<ProfileLink[]>(),
  constraints: text('constraints', { mode: 'json' }).$type<ProfileConstraints>(),
  experiences: text('experiences', { mode: 'json' }).$type<ProfileExperience[]>(),
  education: text('education', { mode: 'json' }).$type<ProfileEducation[]>(),
  skills: text('skills', { mode: 'json' }).$type<ProfileSkills>(),
  certifications: text('certifications', { mode: 'json' }).$type<
    ProfileCertification[]
  >(),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
})

export const documents = sqliteTable('documents', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  kind: text('kind').notNull().default('resume'), // 'resume'
  filename: text('filename').notNull(),
  path: text('path').notNull(),
  extractedText: text('extracted_text'),
  uploadedAt: text('uploaded_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
})

export const jobs = sqliteTable('jobs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  source: text('source').notNull(), // portal / adapter name
  externalId: text('external_id'),
  url: text('url'),
  title: text('title').notNull(),
  company: text('company').notNull(),
  location: text('location'),
  remote: integer('remote', { mode: 'boolean' }),
  salary: text('salary'),
  description: text('description'),
  postedAt: text('posted_at'),
  deadline: text('deadline'),
  hash: text('hash').notNull().unique(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
})

export const jobMatches = sqliteTable('job_matches', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  jobId: integer('job_id')
    .notNull()
    .unique()
    .references(() => jobs.id, { onDelete: 'cascade' }),
  scores: text('scores', { mode: 'json' }).$type<MatchScores>(),
  overall: integer('overall').notNull(), // 0-100
  verdict: text('verdict').$type<MatchVerdict>().notNull(),
  strengths: text('strengths', { mode: 'json' }).$type<string[]>(),
  gaps: text('gaps', { mode: 'json' }).$type<string[]>(),
  status: text('status').$type<MatchStatus>().notNull().default('new'),
  rankedAt: text('ranked_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
})

export const applications = sqliteTable('applications', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  jobId: integer('job_id')
    .notNull()
    .references(() => jobs.id, { onDelete: 'cascade' }),
  cvHtmlPath: text('cv_html_path'),
  cvPdfPath: text('cv_pdf_path'),
  letterHtmlPath: text('letter_html_path'),
  letterPdfPath: text('letter_pdf_path'),
  atsReport: text('ats_report', { mode: 'json' }).$type<AtsReport>(),
  tailoringNotes: text('tailoring_notes', { mode: 'json' }).$type<string[]>(),
  status: text('status').$type<ApplicationStatus>().notNull().default('draft'),
  notes: text('notes'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
})

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(), // aiProvider, cronSchedule, etc.
  value: text('value'),
})

export const scanRuns = sqliteTable('scan_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  startedAt: text('started_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
  finishedAt: text('finished_at'),
  found: integer('found').notNull().default(0),
  new: integer('new').notNull().default(0),
  error: text('error'),
})

// ---------------------------------------------------------------------------
// Inferred row types (handy for server + UI code)
// ---------------------------------------------------------------------------

export type Profile = typeof profile.$inferSelect
export type NewProfile = typeof profile.$inferInsert
export type Document = typeof documents.$inferSelect
export type NewDocument = typeof documents.$inferInsert
export type Job = typeof jobs.$inferSelect
export type NewJob = typeof jobs.$inferInsert
export type JobMatch = typeof jobMatches.$inferSelect
export type NewJobMatch = typeof jobMatches.$inferInsert
export type Application = typeof applications.$inferSelect
export type NewApplication = typeof applications.$inferInsert
export type Setting = typeof settings.$inferSelect
export type ScanRun = typeof scanRuns.$inferSelect
