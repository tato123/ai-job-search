import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { getDb } from '~/server/db/db'
import { documents, profile as profileTable } from '~/server/db/schema'
import { extractProfileOutput, type StructuredProfile } from '~/server/ai/tasks'
import { runAi } from '~/server/ai/provider'
import { extractResumeText, ExtractionError } from '~/server/profile/extract'
import { isAcceptedFilename, saveUpload } from '~/server/profile/storage'

/*
 * Profile server functions (SPEC §4.2).
 *
 *   getProfile     — load the single profile row (id=1) + last upload metadata.
 *   uploadResume   — store the file, extract text, run extract_profile, return
 *                    the extracted (unsaved) profile for the user to review.
 *   saveProfile    — persist the reviewed/edited profile to the id=1 row.
 *
 * The upload step never auto-persists to the profile row: the user reviews the
 * extraction in the editable form and clicks Save (with a confirm dialog when it
 * would overwrite edits, handled in the UI).
 */

// ---------------------------------------------------------------------------
// Shapes returned to the client
// ---------------------------------------------------------------------------

export interface LastUpload {
  filename: string
  uploadedAt: string
}

export interface ProfileData {
  /** True once the profile row has ever been saved. */
  hasProfile: boolean
  profile: StructuredProfile
  lastUpload: LastUpload | null
}

export interface UploadResult {
  filename: string
  documentId: number
  /** Freshly extracted profile — not yet persisted. */
  profile: StructuredProfile
}

/** A fully-populated but empty structured profile (all fields present). */
export function emptyProfile(): StructuredProfile {
  return {
    fullName: '',
    email: '',
    phone: '',
    location: '',
    headline: '',
    summary: '',
    links: [],
    constraints: { locations: [], dealBreakers: [], targets: [] },
    experiences: [],
    education: [],
    skills: { primary: [], secondary: [] },
    certifications: [],
  }
}

// ---------------------------------------------------------------------------
// getProfile
// ---------------------------------------------------------------------------

export const getProfile = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ProfileData> => {
    const db = getDb()
    const row = db
      .select()
      .from(profileTable)
      .where(eq(profileTable.id, 1))
      .get()

    const lastDoc = db
      .select()
      .from(documents)
      .orderBy(documents.id)
      .all()
      .at(-1)

    const lastUpload: LastUpload | null = lastDoc
      ? { filename: lastDoc.filename, uploadedAt: lastDoc.uploadedAt }
      : null

    if (!row) {
      return { hasProfile: false, profile: emptyProfile(), lastUpload }
    }

    const base = emptyProfile()
    const profile: StructuredProfile = {
      ...base,
      fullName: row.fullName ?? '',
      email: row.email ?? '',
      phone: row.phone ?? '',
      location: row.location ?? '',
      headline: row.headline ?? '',
      summary: row.summary ?? '',
      links: row.links ?? [],
      constraints: row.constraints ?? base.constraints,
      experiences: row.experiences ?? [],
      education: row.education ?? [],
      skills: row.skills ?? base.skills,
      certifications: row.certifications ?? [],
    }

    return { hasProfile: true, profile, lastUpload }
  },
)

// ---------------------------------------------------------------------------
// uploadResume
// ---------------------------------------------------------------------------

export const uploadResume = createServerFn({ method: 'POST' })
  .validator((data: unknown) => {
    if (!(data instanceof FormData)) {
      throw new Error('Expected a file upload.')
    }
    const file = data.get('file')
    if (!(file instanceof File) || file.size === 0) {
      throw new Error('Please choose a file to upload.')
    }
    if (!isAcceptedFilename(file.name)) {
      throw new Error('Please upload a PDF, TXT, or Markdown file.')
    }
    return { file }
  })
  .handler(async ({ data }): Promise<UploadResult> => {
    const { file } = data

    // 1. Store the raw file under data/uploads/.
    const stored = await saveUpload(file)

    // 2. Extract plain text (pdftotext for PDFs, direct read for txt/md).
    let extractedText: string
    try {
      extractedText = await extractResumeText(stored.path, stored.originalName)
    } catch (err) {
      if (err instanceof ExtractionError) throw new Error(err.message)
      throw err
    }

    // 3. Record the document.
    const db = getDb()
    const inserted = db
      .insert(documents)
      .values({
        kind: 'resume',
        filename: stored.originalName,
        path: stored.path,
        extractedText,
      })
      .returning({ id: documents.id })
      .get()

    // 4. Run the extract_profile AI task (fixture provider by default).
    const extracted = await runAi('extract_profile', {
      resumeText: extractedText,
      filename: stored.originalName,
    })

    return {
      filename: stored.originalName,
      documentId: inserted.id,
      profile: extracted,
    }
  })

// ---------------------------------------------------------------------------
// saveProfile
// ---------------------------------------------------------------------------

export const saveProfile = createServerFn({ method: 'POST' })
  .validator((data: unknown): StructuredProfile => extractProfileOutput.parse(data))
  .handler(async ({ data }): Promise<ProfileData> => {
    const db = getDb()
    const now = new Date().toISOString()

    const values = {
      id: 1 as const,
      fullName: data.fullName,
      email: data.email,
      phone: data.phone,
      location: data.location,
      headline: data.headline,
      summary: data.summary,
      links: data.links,
      constraints: data.constraints,
      experiences: data.experiences,
      education: data.education,
      skills: data.skills,
      certifications: data.certifications,
      updatedAt: now,
    }

    db.insert(profileTable)
      .values(values)
      .onConflictDoUpdate({ target: profileTable.id, set: values })
      .run()

    const lastDoc = db
      .select()
      .from(documents)
      .orderBy(documents.id)
      .all()
      .at(-1)

    return {
      hasProfile: true,
      profile: data,
      lastUpload: lastDoc
        ? { filename: lastDoc.filename, uploadedAt: lastDoc.uploadedAt }
        : null,
    }
  })
