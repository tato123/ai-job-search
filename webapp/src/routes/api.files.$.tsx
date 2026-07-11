import { createFileRoute } from '@tanstack/react-router'

/*
 * Generated-artifact file server (SPEC §6 / §4.4).
 *
 *   GET /api/files/<appId>/<filename>
 *
 * Streams a generated CV/cover-letter file (cv.pdf, cv.html, letter.pdf,
 * letter.html) for iframe previews and downloads. This is a TanStack Start
 * server route: the GET handler returns a raw Response, so the app router never
 * renders a component for it.
 *
 * The module keeps only client-safe imports at the top level — all Node
 * built-ins are dynamically imported inside the handler so this route can sit in
 * the shared route tree without pulling `node:fs` into the client bundle.
 *
 * Security: appId must be all digits and filename must match [a-z0-9_.-] with
 * no '..' — any traversal attempt or unexpected shape yields a 404. Files are
 * only ever read from data/generated/<appId>/, resolved and re-checked to stay
 * inside that root.
 */

const FILENAME_RE = /^[a-z0-9_.-]+$/
const APPID_RE = /^\d+$/

const CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  html: 'text/html; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
}

function notFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

/** Parse "<appId>/<filename>" from the path after /api/files/. */
function parseTarget(rest: string): { appId: string; filename: string } | null {
  // Reject any traversal or backslash tricks up front.
  if (rest.includes('..') || rest.includes('\\')) return null
  const parts = rest.split('/').filter(Boolean)
  if (parts.length !== 2) return null
  const [appId, filename] = parts
  if (!APPID_RE.test(appId)) return null
  if (!FILENAME_RE.test(filename)) return null
  if (filename.startsWith('.')) return null
  return { appId, filename }
}

export const Route = createFileRoute('/api/files/$')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { readFile, stat } = await import('node:fs/promises')
        const { resolve } = await import('node:path')

        const url = new URL(request.url)
        const marker = '/api/files/'
        const idx = url.pathname.indexOf(marker)
        if (idx === -1) return notFound()

        let rest: string
        try {
          rest = decodeURIComponent(url.pathname.slice(idx + marker.length))
        } catch {
          return notFound()
        }

        const target = parseTarget(rest)
        if (!target) return notFound()

        const generatedDir = resolve(process.cwd(), 'data', 'generated')
        const baseDir = resolve(generatedDir, target.appId)
        const filePath = resolve(baseDir, target.filename)

        // Defense in depth: the resolved path must stay inside the app's dir.
        // (filename is already validated to [a-z0-9_.-] with no '..'.)
        if (!filePath.startsWith(baseDir + '/')) return notFound()

        try {
          const info = await stat(filePath)
          if (!info.isFile()) return notFound()
        } catch {
          return notFound()
        }

        const ext = target.filename.split('.').pop()?.toLowerCase() ?? ''
        const contentType = CONTENT_TYPES[ext] ?? 'application/octet-stream'

        const data = await readFile(filePath)
        return new Response(new Uint8Array(data), {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Content-Length': String(data.length),
            'Content-Disposition': `inline; filename="${target.filename}"`,
            'Cache-Control': 'no-store',
          },
        })
      },
    },
  },
})
