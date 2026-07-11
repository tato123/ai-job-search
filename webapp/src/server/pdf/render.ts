/*
 * HTML -> PDF rendering via Playwright Chromium (SPEC §1/§6.4).
 *
 * A single headless Chromium instance is reused across calls (lazy singleton):
 * launching Chromium is the expensive step, so the generation pipeline pays it
 * once and every subsequent CV/letter render reuses the browser.
 *
 * page.pdf() runs against `page.setContent(html)` with printBackground so the
 * templates' print CSS (@page size/margins, background rules) is honoured.
 */

import { chromium, type Browser } from 'playwright'

let browserPromise: Promise<Browser> | null = null

/** Lazily launch (once) and reuse a single headless Chromium instance. */
async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true }).catch((err) => {
      // Reset so a later call can retry (e.g. after `playwright install`).
      browserPromise = null
      throw new Error(
        `Failed to launch Chromium for PDF rendering. Ensure it is installed ` +
          `(bunx playwright install chromium). Underlying error: ${String(err)}`,
      )
    })
  }
  return browserPromise
}

export interface RenderPdfOptions {
  /** Print background colors/images (needed for the accent rules). Default true. */
  printBackground?: boolean
  /** Paper format. Default 'Letter' per SPEC. */
  format?: 'Letter' | 'A4'
}

/**
 * Render a full HTML document string to a PDF buffer.
 * Margins/size come from the document's own @page CSS, so we pass
 * preferCSSPageSize and do not override margins here.
 */
export async function renderPdf(
  html: string,
  options: RenderPdfOptions = {},
): Promise<Buffer> {
  const browser = await getBrowser()
  const context = await browser.newContext()
  const page = await context.newPage()
  try {
    await page.setContent(html, { waitUntil: 'networkidle' })
    const pdf = await page.pdf({
      format: options.format ?? 'Letter',
      printBackground: options.printBackground ?? true,
      preferCSSPageSize: true,
    })
    return pdf
  } finally {
    await page.close().catch(() => {})
    await context.close().catch(() => {})
  }
}

/** Render HTML and write the PDF to `outPath`, returning the byte length. */
export async function renderPdfToFile(
  html: string,
  outPath: string,
  options: RenderPdfOptions = {},
): Promise<number> {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const { dirname } = await import('node:path')
  await mkdir(dirname(outPath), { recursive: true })
  const buffer = await renderPdf(html, options)
  await writeFile(outPath, buffer)
  return buffer.length
}

/** Close the shared browser (e.g. on script shutdown). Safe to call anytime. */
export async function closePdfBrowser(): Promise<void> {
  if (!browserPromise) return
  const current = browserPromise
  browserPromise = null
  try {
    const browser = await current
    await browser.close()
  } catch {
    /* already closed / failed to launch — nothing to do */
  }
}
