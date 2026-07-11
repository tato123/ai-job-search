/*
 * Cover letter HTML template (SPEC §6.3).
 *
 * Single-column, print-CSS (Letter size, @page margins), system font stack.
 * Structure: sender block, date, recipient/company line, greeting, 3-4 body
 * paragraphs, closing + signature. Designed to sit comfortably on one page.
 */

export interface LetterTemplateData {
  fullName: string
  email: string
  phone?: string
  location?: string
  /** ISO or human date; if omitted, today's date (long form) is used. */
  date?: string
  company: string
  jobTitle: string
  jobLocation?: string
  greeting: string
  paragraphs: string[]
  closing: string
  signature: string
}

function esc(value: string | undefined | null): string {
  if (value == null) return ''
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function longDate(input?: string): string {
  const d = input ? new Date(input) : new Date()
  const valid = !Number.isNaN(d.getTime())
  const use = valid ? d : new Date()
  return use.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

/** Render the cover letter as a standalone HTML document. */
export function renderLetterHtml(data: LetterTemplateData): string {
  const contactBits = [data.email, data.phone, data.location]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .map(esc)
  const recipientBits = [
    data.jobTitle ? `Re: ${esc(data.jobTitle)}` : '',
    esc(data.company),
    data.jobLocation ? esc(data.jobLocation) : '',
  ].filter(Boolean)

  const paragraphs = (data.paragraphs ?? [])
    .filter((p) => (p ?? '').trim())
    .map((p) => `<p>${esc(p)}</p>`)
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(data.fullName)} — Cover letter for ${esc(data.company)}</title>
<style>
  :root {
    --ink: #18181b;
    --muted: #52525b;
    --faint: #71717a;
    --rule: #d4d4d8;
    --accent: #4338ca;
  }
  * { box-sizing: border-box; }
  @page { size: Letter; margin: 0.9in 0.9in; }
  html, body { padding: 0; margin: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto,
      Helvetica, Arial, sans-serif;
    color: var(--ink);
    font-size: 11pt;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }

  .sender { margin-bottom: 22px; }
  .sender .name {
    font-size: 17pt;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--accent);
    margin: 0 0 3px;
  }
  .sender .contact { font-size: 9.5pt; color: var(--muted); }
  .sender .contact .sep { margin: 0 7px; color: var(--rule); }

  .meta { margin-bottom: 18px; }
  .meta .date { color: var(--muted); font-size: 10pt; margin-bottom: 12px; }
  .meta .recipient { color: var(--ink); font-size: 10.5pt; line-height: 1.4; }
  .meta .recipient div:first-child { font-weight: 600; }

  .greeting { margin: 0 0 12px; }
  .body p { margin: 0 0 11px; }
  .body p:last-child { margin-bottom: 0; }

  .closing { margin-top: 20px; }
  .closing .signoff { margin: 0 0 26px; }
  .closing .sign {
    font-weight: 600;
    color: var(--ink);
  }
</style>
</head>
<body>
  <div class="sender">
    <div class="name">${esc(data.fullName)}</div>
    ${
      contactBits.length
        ? `<div class="contact">${contactBits.join(
            '<span class="sep">•</span>',
          )}</div>`
        : ''
    }
  </div>

  <div class="meta">
    <div class="date">${longDate(data.date)}</div>
    ${
      recipientBits.length
        ? `<div class="recipient">${recipientBits
            .map((b) => `<div>${b}</div>`)
            .join('')}</div>`
        : ''
    }
  </div>

  <p class="greeting">${esc(data.greeting)}</p>
  <div class="body">${paragraphs}</div>

  <div class="closing">
    <p class="signoff">${esc(data.closing)}</p>
    <div class="sign">${esc(data.signature)}</div>
  </div>
</body>
</html>`
}
