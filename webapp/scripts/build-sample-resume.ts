/*
 * Build the sample resume PDF used by the /profile upload test.
 *
 * Renders fixtures/resume/sample-resume.html through the app's own
 * Playwright-based PDF renderer (src/server/pdf/render.ts) to
 * fixtures/resume/sample-resume.pdf. Run with `bun run build:sample-resume`
 * (tsx/Node — Playwright launches Chromium under Node).
 *
 * Note: the repo root .gitignore ignores *.pdf globally, so the generated
 * file must be committed with `git add -f`.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderPdfToFile, closePdfBrowser } from '../src/server/pdf/render'

async function main() {
  const htmlPath = resolve(process.cwd(), 'fixtures', 'resume', 'sample-resume.html')
  const outPath = resolve(process.cwd(), 'fixtures', 'resume', 'sample-resume.pdf')
  const html = readFileSync(htmlPath, 'utf8')
  const bytes = await renderPdfToFile(html, outPath)
  console.log(`Wrote ${outPath} (${bytes} bytes)`)
  await closePdfBrowser()
}

main().catch((err) => {
  console.error('Failed to build sample resume PDF:', err)
  process.exit(1)
})
