import { z } from 'zod'

/*
 * AI task contracts (SPEC §5/§6). FROZEN after Phase 1 — Phase 2 agents build to
 * these schemas and MUST NOT change them.
 *
 * Four tasks: extract_profile, rank_job, tailor_cv, cover_letter.
 * Each has a zod input + output schema. The `runAi` signature and the
 * TaskInput/TaskOutput maps are derived from these schemas so provider
 * implementations (fixture / openai-compatible / anthropic, see provider.ts in
 * Phase 2A) are fully type-checked against them.
 */

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

export const linkSchema = z.object({
  label: z.string(),
  url: z.string(),
})

export const constraintsSchema = z.object({
  locations: z.array(z.string()).default([]),
  dealBreakers: z.array(z.string()).default([]),
  targets: z.array(z.string()).default([]),
})

export const experienceSchema = z.object({
  title: z.string(),
  company: z.string(),
  location: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  current: z.boolean().optional(),
  bullets: z.array(z.string()).default([]),
})

export const educationSchema = z.object({
  degree: z.string(),
  field: z.string().optional(),
  institution: z.string(),
  startYear: z.string().optional(),
  endYear: z.string().optional(),
  details: z.string().optional(),
})

export const skillsSchema = z.object({
  primary: z.array(z.string()).default([]),
  secondary: z.array(z.string()).default([]),
})

export const certificationSchema = z.object({
  name: z.string(),
  hours: z.number().optional(),
  completed: z.string().optional(),
})

/** Canonical structured profile — output of extract_profile, input to the rest. */
export const profileSchema = z.object({
  fullName: z.string(),
  email: z.string(),
  phone: z.string().optional().default(''),
  location: z.string().optional().default(''),
  headline: z.string().optional().default(''),
  summary: z.string().optional().default(''),
  links: z.array(linkSchema).default([]),
  constraints: constraintsSchema.default({
    locations: [],
    dealBreakers: [],
    targets: [],
  }),
  experiences: z.array(experienceSchema).default([]),
  education: z.array(educationSchema).default([]),
  skills: skillsSchema.default({ primary: [], secondary: [] }),
  certifications: z.array(certificationSchema).default([]),
})

/** Lightweight job posting shape passed into ranking / generation tasks. */
export const jobPostingSchema = z.object({
  id: z.number().optional(),
  title: z.string(),
  company: z.string(),
  location: z.string().optional().default(''),
  remote: z.boolean().optional(),
  salary: z.string().optional(),
  description: z.string().default(''),
  url: z.string().optional(),
  postedAt: z.string().optional(),
  deadline: z.string().optional(),
})

// ---------------------------------------------------------------------------
// extract_profile
// ---------------------------------------------------------------------------

export const extractProfileInput = z.object({
  /** Raw text extracted from the uploaded resume (PDF/TXT/MD). */
  resumeText: z.string(),
  filename: z.string().optional(),
})

export const extractProfileOutput = profileSchema

// ---------------------------------------------------------------------------
// rank_job
// ---------------------------------------------------------------------------

export const matchScoresSchema = z.object({
  technical: z.number().min(0).max(100),
  experience: z.number().min(0).max(100),
  logistics: z.number().min(0).max(100),
  career: z.number().min(0).max(100),
})

export const rankJobInput = z.object({
  profile: profileSchema,
  job: jobPostingSchema,
})

export const rankJobOutput = z.object({
  scores: matchScoresSchema,
  overall: z.number().min(0).max(100),
  verdict: z.enum(['strong', 'good', 'moderate', 'weak']),
  strengths: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  /** One-line, user-facing rationale ("Strong match on your core skills."). */
  summary: z.string().optional().default(''),
})

// ---------------------------------------------------------------------------
// tailor_cv
// ---------------------------------------------------------------------------

/** A single experience block after tailoring: only the selected bullets, reordered. */
export const tailoredExperienceSchema = z.object({
  title: z.string(),
  company: z.string(),
  location: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  current: z.boolean().optional(),
  /** Bullets chosen + reworded for this job, in the order they should appear. */
  bullets: z.array(z.string()).default([]),
})

export const tailorCvInput = z.object({
  profile: profileSchema,
  job: jobPostingSchema,
})

export const tailorCvOutput = z.object({
  /** Rewritten professional summary targeted at this posting. */
  summary: z.string(),
  /** Optional targeted headline / title line for the CV top. */
  headline: z.string().optional().default(''),
  /** Experiences with job-relevant bullets selected and reordered. */
  experiences: z.array(tailoredExperienceSchema).default([]),
  education: z.array(educationSchema).default([]),
  /** Skills ordered by relevance to the posting (most relevant first). */
  orderedSkills: z.array(z.string()).default([]),
  certifications: z.array(certificationSchema).default([]),
  /** Human-readable "what was emphasized and why" notes for the ATS/notes UI. */
  tailoringNotes: z.array(z.string()).default([]),
})

// ---------------------------------------------------------------------------
// cover_letter
// ---------------------------------------------------------------------------

export const coverLetterInput = z.object({
  profile: profileSchema,
  job: jobPostingSchema,
})

export const coverLetterOutput = z.object({
  /** Recipient line, e.g. "Dear Hiring Manager,". */
  greeting: z.string(),
  /** 3-4 body paragraphs, in order. */
  paragraphs: z.array(z.string()).min(1),
  /** Sign-off line, e.g. "Sincerely,". */
  closing: z.string(),
  /** Signature name (usually the candidate's full name). */
  signature: z.string(),
})

// ---------------------------------------------------------------------------
// Task registry + type maps
// ---------------------------------------------------------------------------

export type AiTask =
  | 'extract_profile'
  | 'rank_job'
  | 'tailor_cv'
  | 'cover_letter'

/** Zod schemas keyed by task — used by provider implementations to validate. */
export const taskSchemas = {
  extract_profile: { input: extractProfileInput, output: extractProfileOutput },
  rank_job: { input: rankJobInput, output: rankJobOutput },
  tailor_cv: { input: tailorCvInput, output: tailorCvOutput },
  cover_letter: { input: coverLetterInput, output: coverLetterOutput },
} as const satisfies Record<AiTask, { input: z.ZodTypeAny; output: z.ZodTypeAny }>

export type TaskInput = {
  extract_profile: z.infer<typeof extractProfileInput>
  rank_job: z.infer<typeof rankJobInput>
  tailor_cv: z.infer<typeof tailorCvInput>
  cover_letter: z.infer<typeof coverLetterInput>
}

export type TaskOutput = {
  extract_profile: z.infer<typeof extractProfileOutput>
  rank_job: z.infer<typeof rankJobOutput>
  tailor_cv: z.infer<typeof tailorCvOutput>
  cover_letter: z.infer<typeof coverLetterOutput>
}

// Convenience aliases for common shapes.
export type StructuredProfile = z.infer<typeof profileSchema>
export type JobPosting = z.infer<typeof jobPostingSchema>
export type RankJobResult = z.infer<typeof rankJobOutput>
export type TailorCvResult = z.infer<typeof tailorCvOutput>
export type CoverLetterResult = z.infer<typeof coverLetterOutput>

/**
 * Provider contract (implemented in server/ai/provider.ts by Phase 2A).
 *   runAi('rank_job', { profile, job }) -> Promise<TaskOutput['rank_job']>
 */
export type RunAi = <T extends AiTask>(
  task: T,
  input: TaskInput[T],
) => Promise<TaskOutput[T]>
