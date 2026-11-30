/*
 * CV HTML template (SPEC §6.3).
 *
 * Produces a clean, single-column, ATS-friendly resume as a full HTML document
 * with print CSS (Letter size, @page margins). Design goals:
 *   - Contact details rendered as literal text in the header (so pdftotext and
 *     any ATS parser reads them) — never carried only by an icon or hyperlink.
 *   - No multi-column layout or tables for core content: reading order in the
 *     extracted text layer matches the visual order.
 *   - System font stack, large name, thin rules between sections, indigo accent
 *     used sparingly (name + section rules) per the app design system.
 *
 * The function is pure: (data) => html string. The PDF renderer feeds this HTML
 * straight into Playwright's page.pdf().
 */

import type {
  ProfileEducation,
  ProfileCertification,
} from '~/server/db/schema'

/** One tailored experience block (from the tailor_cv AI output). */
export interface CvExperience {
  title: string
  company: string
  location?: string
  startDate?: string
  endDate?: string
  current?: boolean
  bullets: string[]
}

export interface CvLink {
  label: string
  url: string
}

export interface CvTemplateData {
  fullName: string
  email: string
  phone?: string
  location?: string
  /** Targeted headline / title line under the name. */
  headline?: string
  links?: CvLink[]
  summary: string
  experiences: CvExperience[]
  education: ProfileEducation[]
  /** Skills ordered most-relevant-first for this posting. */
  skills: string[]
  certifications?: ProfileCertification[]
}

/** Minimal HTML-escape for text interpolated into the template. */
function esc(value: string | undefined | null): string {
  if (value == null) return ''
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Format a start/end date range, honouring the `current` flag. */
function dateRange(exp: {
  startDate?: string
  endDate?: string
  current?: boolean
}): string {
  const start = (exp.startDate ?? '').trim()
  const end = exp.current ? 'Present' : (exp.endDate ?? '').trim()
  if (start && end) return `${esc(start)} – ${esc(end)}`
  return esc(start || end)
}

function eduDateRange(edu: ProfileEducation): string {
  const start = (edu.startYear ?? '').trim()
  const end = (edu.endYear ?? '').trim()
  if (start && end) return `${esc(start)} – ${esc(end)}`
  return esc(start || end)
}

/** Join the contact line as literal, ATS-readable text (bullet-separated). */
function contactLine(data: CvTemplateData): string {
  const parts = [data.email, data.phone, data.location]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .map(esc)
  return parts.join('<span class="sep">•</span>')
}

function linksLine(links: CvLink[] | undefined): string {
  if (!links || links.length === 0) return ''
  const parts = links
    .filter((l) => l && (l.url || l.label))
    .map((l) => {
      // Show the URL as literal text (ATS-readable), linked for humans.
      const shown = esc(l.url || l.label)
      const href = esc(l.url || l.label)
      return `<a href="${href}">${shown}</a>`
    })
  if (parts.length === 0) return ''
  return `<div class="links">${parts.join('<span class="sep">•</span>')}</div>`
}

function experienceBlock(exp: CvExperience): string {
  const bullets = (exp.bullets ?? [])
    .map((b) => `<li>${esc(b)}</li>`)
    .join('')
  const range = dateRange(exp)
  const loc = (exp.location ?? '').trim()
  const metaRight = [range].filter(Boolean).join('')
  return `
    <div class="entry">
      <div class="entry-head">
        <div class="entry-title">
          <span class="role">${esc(exp.title)}</span>
          <span class="at">at</span>
          <span class="org">${esc(exp.company)}</span>
        </div>
        <div class="entry-meta">${metaRight}</div>
      </div>
      ${loc ? `<div class="entry-sub">${esc(loc)}</div>` : ''}
      ${bullets ? `<ul class="bullets">${bullets}</ul>` : ''}
    </div>`
}

function educationBlock(edu: ProfileEducation): string {
  const degree = [edu.degree, edu.field].filter(Boolean).join(', ')
  return `
    <div class="entry">
      <div class="entry-head">
        <div class="entry-title">
          <span class="role">${esc(degree)}</span>
          <span class="at">·</span>
          <span class="org">${esc(edu.institution)}</span>
        </div>
        <div class="entry-meta">${eduDateRange(edu)}</div>
      </div>
      ${edu.details ? `<div class="entry-sub">${esc(edu.details)}</div>` : ''}
    </div>`
}

function certLine(cert: ProfileCertification): string {
  const bits = [cert.name]
  if (cert.hours) bits.push(`${cert.hours}h`)
  if (cert.completed) bits.push(esc(cert.completed))
  return `<li>${bits.map((b) => esc(String(b))).join(' — ')}</li>`
}

/** Render the full CV as a standalone HTML document. */
export function renderCvHtml(data: CvTemplateData): string {
  const skills = (data.skills ?? []).filter(Boolean)
  const experiences = (data.experiences ?? []).filter(Boolean)
  const education = (data.education ?? []).filter(Boolean)
  const certifications = (data.certifications ?? []).filter(Boolean)

  const section = (title: string, body: string) =>
    body.trim()
      ? `<section class="sec"><h2>${esc(title)}</h2>${body}</section>`
      : ''

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(data.fullName)} — Resume</title>
<style>
  :root {
    --ink: #18181b;        /* zinc-900 */
    --muted: #52525b;      /* zinc-600 */
    --faint: #71717a;      /* zinc-500 */
    --rule: #d4d4d8;       /* zinc-300 */
    --accent: #4338ca;     /* indigo-700 */
  }
  * { box-sizing: border-box; }
  @page { size: Letter; margin: 0.65in 0.7in; }
  html, body { padding: 0; margin: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto,
      Helvetica, Arial, sans-serif;
    color: var(--ink);
    font-size: 10.5pt;
    line-height: 1.42;
    -webkit-font-smoothing: antialiased;
  }

  /* Header ---------------------------------------------------------------- */
  header.cv-head { margin-bottom: 14px; }
  h1.name {
    font-size: 22pt;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--accent);
    margin: 0 0 2px;
  }
  .headline {
    font-size: 11pt;
    font-weight: 500;
    color: var(--muted);
    margin: 0 0 8px;
  }
  .contact {
    font-size: 9.5pt;
    color: var(--muted);
  }
  .contact .sep, .links .sep { margin: 0 7px; color: var(--rule); }
  .links { font-size: 9.5pt; margin-top: 3px; }
  a { color: var(--accent); text-decoration: none; }

  /* Sections -------------------------------------------------------------- */
  section.sec { margin-top: 15px; }
  section.sec h2 {
    font-size: 9.5pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.09em;
    color: var(--accent);
    margin: 0 0 8px;
    padding-bottom: 4px;
    border-bottom: 1.25px solid var(--rule);
  }
  .summary { margin: 0; color: var(--ink); }

  /* Entries --------------------------------------------------------------- */
  .entry { margin-bottom: 11px; }
  .entry:last-child { margin-bottom: 0; }
  .entry-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  .entry-title { font-size: 10.75pt; }
  .entry-title .role { font-weight: 700; color: var(--ink); }
  .entry-title .at { color: var(--faint); font-weight: 400; margin: 0 3px; }
  .entry-title .org { font-weight: 600; color: var(--ink); }
  .entry-meta {
    font-size: 9pt;
    color: var(--faint);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .entry-sub { font-size: 9pt; color: var(--faint); margin-top: 1px; }
  ul.bullets { margin: 5px 0 0; padding-left: 16px; }
  ul.bullets li { margin: 0 0 3px; padding-left: 2px; }

  /* Skills ---------------------------------------------------------------- */
  .skills { margin: 0; color: var(--ink); }
  .skills .skill { display: inline-block; }
  .skills .skill:not(:last-child)::after {
    content: '•';
    color: var(--rule);
    margin: 0 7px;
  }
  ul.certs { margin: 0; padding-left: 16px; }
  ul.certs li { margin: 0 0 3px; }

  /* Keep an entry's title with at least its first lines. */
  .entry { break-inside: avoid; }
  section.sec h2 { break-after: avoid; }
</style>
</head>
<body>
  <header class="cv-head">
    <h1 class="name">${esc(data.fullName)}</h1>
    ${data.headline ? `<p class="headline">${esc(data.headline)}</p>` : ''}
    <div class="contact">${contactLine(data)}</div>
    ${linksLine(data.links)}
  </header>

  ${section('Summary', `<p class="summary">${esc(data.summary)}</p>`)}
  ${section('Experience', experiences.map(experienceBlock).join(''))}
  ${section(
    'Skills',
    skills.length
      ? `<p class="skills">${skills
          .map((s) => `<span class="skill">${esc(s)}</span>`)
          .join('')}</p>`
      : '',
  )}
  ${section('Education', education.map(educationBlock).join(''))}
  ${section(
    'Certifications',
    certifications.length
      ? `<ul class="certs">${certifications.map(certLine).join('')}</ul>`
      : '',
  )}
</body>
</html>`
}
