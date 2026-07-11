import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'

/*
 * Resume upload storage (SPEC §4.2).
 *
 * Uploaded resumes are written to webapp/data/uploads/ — a runtime directory
 * that is gitignored (see webapp/.gitignore `data/`). Each file is stored under
 * a collision-proof name that still preserves the original filename so the UI
 * can show the user what they uploaded.
 */

/** Directory that holds uploaded resume files. Created on demand. */
export const UPLOADS_DIR = resolve(process.cwd(), 'data', 'uploads')

/** Resume formats we accept (SPEC §1: PDF via pdftotext, TXT, MD). */
export const ACCEPTED_EXTENSIONS = ['.pdf', '.txt', '.md'] as const
export type AcceptedExtension = (typeof ACCEPTED_EXTENSIONS)[number]

/** Ensure the uploads directory exists. */
export function ensureUploadsDir(): void {
  if (!existsSync(UPLOADS_DIR)) mkdirSync(UPLOADS_DIR, { recursive: true })
}

/** Lowercase file extension including the dot, e.g. ".pdf". */
export function fileExtension(filename: string): string {
  return extname(filename).toLowerCase()
}

/** Is this filename one of the accepted resume formats? */
export function isAcceptedFilename(filename: string): boolean {
  return (ACCEPTED_EXTENSIONS as readonly string[]).includes(
    fileExtension(filename),
  )
}

/**
 * Replace characters that are unsafe in a filename with dashes, while keeping
 * the extension intact. "Alex Morgan Résumé (v2).pdf" -> "alex-morgan-resume-v2.pdf".
 */
function sanitizeFilename(filename: string): string {
  const ext = fileExtension(filename)
  const base = filename.slice(0, filename.length - ext.length)
  const safeBase =
    base
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'resume'
  return `${safeBase}${ext}`
}

export interface StoredUpload {
  /** Absolute path the file was written to. */
  path: string
  /** Original filename as provided by the user. */
  originalName: string
  /** On-disk (collision-proof) filename. */
  storedName: string
}

/**
 * Persist an uploaded resume file to the uploads directory. The stored name is
 * prefixed with a timestamp so repeated uploads of the same filename never
 * clobber each other.
 */
export async function saveUpload(file: File): Promise<StoredUpload> {
  ensureUploadsDir()
  const originalName = file.name || 'resume'
  const storedName = `${Date.now()}-${sanitizeFilename(originalName)}`
  const path = resolve(UPLOADS_DIR, storedName)
  const bytes = Buffer.from(await file.arrayBuffer())
  writeFileSync(path, bytes)
  return { path, originalName, storedName }
}
