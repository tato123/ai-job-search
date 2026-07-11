import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { fileExtension } from '~/server/profile/storage'

/*
 * Resume text extraction (SPEC §4.2).
 *
 *   .pdf        -> the `pdftotext` CLI (poppler) with `-layout` to preserve the
 *                  visual reading order, streamed to stdout ("-").
 *   .txt / .md  -> read directly as UTF-8.
 *
 * The extracted text is stored on the documents row and fed to the
 * extract_profile AI task.
 */

const execFileAsync = promisify(execFile)

/** Thrown when a resume can't be turned into text (bad format, empty, tool error). */
export class ExtractionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ExtractionError'
  }
}

/** Extract plain text from a PDF using the pdftotext CLI. */
async function extractPdf(filePath: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      'pdftotext',
      ['-layout', filePath, '-'],
      { maxBuffer: 32 * 1024 * 1024 },
    )
    return stdout
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    if (/ENOENT/.test(detail)) {
      throw new ExtractionError(
        "We couldn't read that PDF because the pdftotext tool isn't installed. " +
          'Try uploading a TXT or Markdown version instead.',
      )
    }
    throw new ExtractionError(
      `We couldn't read the text from that PDF. Please try another file. (${detail})`,
    )
  }
}

/**
 * Extract resume text from an uploaded file. Dispatches on the extension of the
 * original filename (the stored path is timestamp-prefixed but keeps the ext).
 */
export async function extractResumeText(
  filePath: string,
  filename: string,
): Promise<string> {
  const ext = fileExtension(filename)

  let text: string
  switch (ext) {
    case '.pdf':
      text = await extractPdf(filePath)
      break
    case '.txt':
    case '.md':
      text = await readFile(filePath, 'utf8')
      break
    default:
      throw new ExtractionError(
        `Unsupported file type "${ext || 'unknown'}". Upload a PDF, TXT, or Markdown file.`,
      )
  }

  const trimmed = text.trim()
  if (!trimmed) {
    throw new ExtractionError(
      "That file didn't contain any readable text. If it's a scanned PDF, try a text-based version.",
    )
  }
  return text
}
