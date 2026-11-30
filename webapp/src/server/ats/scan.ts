/*
 * ATS readability scan (SPEC §6.5).
 *
 * Runs `pdftotext -layout` on the generated CV PDF and verifies what an ATS
 * parser would actually see in the embedded text layer:
 *   - extraction is non-empty
 *   - no garbage glyph markers: `(cid:` or the U+FFFD replacement char
 *   - the candidate's email + phone appear as literal text (phone matched with
 *     separators normalized, so "+1 555 014 2288" matches "+15550142288")
 *   - the candidate's name appears
 * Then it scores keyword coverage: it pulls the top ~15 salient terms from the
 * posting (tf scoring + stopwords, favouring capitalized tech terms and
 * repeated phrases) and checks each against the CV text.
 *
 * Output conforms to the frozen `AtsReport` shape in server/db/schema.ts.
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type {
  AtsReport,
  AtsCheck,
  AtsKeyword,
} from '~/server/db/schema'

const execFileAsync = promisify(execFile)

const REPLACEMENT_CHAR = '�'

export interface ScanInput {
  /** Absolute path to the generated CV PDF. */
  pdfPath: string
  /** Posting text (title + description) to mine keywords from. */
  postingText: string
  /** Hiring company name — its tokens are excluded from keyword mining. */
  company?: string
  /** Candidate contact facts to verify are literally present. */
  fullName: string
  email: string
  phone?: string
}

// ---------------------------------------------------------------------------
// PDF text extraction
// ---------------------------------------------------------------------------

export interface ExtractResult {
  text: string
  /** True when pdftotext ran; false when the binary is unavailable. */
  available: boolean
  error?: string
}

/** Extract the PDF text layer with `pdftotext -layout` (poppler). */
export async function extractPdfText(pdfPath: string): Promise<ExtractResult> {
  try {
    // `-` writes to stdout; -layout preserves reading order/columns.
    const { stdout } = await execFileAsync(
      'pdftotext',
      ['-layout', pdfPath, '-'],
      { maxBuffer: 8 * 1024 * 1024 },
    )
    return { text: stdout, available: true }
  } catch (err) {
    const e = err as NodeJS.ErrnoException
    if (e.code === 'ENOENT') {
      return { text: '', available: false, error: 'pdftotext not installed' }
    }
    return { text: '', available: false, error: String(err) }
  }
}

// ---------------------------------------------------------------------------
// Keyword extraction (deterministic tf scoring)
// ---------------------------------------------------------------------------

const STOPWORDS = new Set([
  // Short function words
  'to', 'of', 'in', 'on', 'is', 'as', 'at', 'be', 'by', 'or', 'an', 'we', 'us',
  'it', 'if', 'do', 'up', 'so', 'no', 'my', 'me', 'he', 'her', 'his', 'its',
  'the', 'and', 'for', 'with', 'you', 'our', 'are', 'will', 'this', 'that',
  'have', 'has', 'had', 'from', 'your', 'who', 'was', 'were', 'they', 'their',
  'them', 'not', 'but', 'all', 'can', 'out', 'use', 'any', 'how', 'why', 'per',
  'via', 'she', 'work', 'working', 'team', 'teams', 'role', 'job', 'help',
  'join', 'looking', 'seeking', 'need', 'years', 'year', 'experience',
  'experienced', 'strong', 'ability', 'skills', 'skill', 'including', 'across',
  'within', 'about', 'into', 'other', 'more', 'most', 'well', 'able', 'plus',
  'like', 'also', 'both', 'while', 'must', 'should', 'would', 'could', 'what',
  'when', 'where', 'which', 'been', 'being', 'each', 'some', 'such', 'than',
  'then', 'these', 'those', 'over', 'under', 'here', 'there', 'get', 'got',
  'make', 'made', 'want', 'love', 'great', 'good', 'best', 'new', 'every',
  'may', 'candidate', 'candidates', 'company', 'companies', 'position',
  'opportunity', 'responsibilities', 'requirements', 'preferred', 'required',
  'nice', 'bonus', 'day', 'days', 'week', 'month', 'time', 'people',
  // Overly-generic posting nouns: they name what most teams build, not a
  // coverable skill, so they read as noise as a resume keyword.
  'features', 'feature', 'product', 'products',
  // Generic role / seniority / section words: real in a posting but noise as a
  // resume keyword to "cover" (they name the role or a posting section, not a
  // skill). These also keep title-fragment bigrams like "senior full" / "stack
  // engineer" from forming, while leaving the real "full stack" phrase intact.
  'senior', 'junior', 'staff', 'principal', 'engineer', 'engineers',
  'developer', 'developers', 'benefits', 'benefit', 'end', 'ends',
  // "CI"/"CD" fall out of tokenizing "CI/CD" on the slash — two-letter
  // fragments that read as noise rather than a coverable skill term.
  'ci', 'cd',
  // Generic posting verbs / filler that add no matching signal
  'hiring', 'hire', 'build', 'building', 'improve', 'improving', 'own', 'owning',
  'drive', 'driving', 'lead', 'leading', 'important', 'core', 'ideal', 'key',
  'deliver', 'delivering', 'ensure', 'ensuring', 'create', 'creating',
  'develop', 'developing', 'support', 'supporting', 'partner', 'partnering',
  'you will', 'we are', 'looking for',
  // Geographic / time-zone words: real in a posting but useless as a resume
  // keyword to "cover" (e.g. "US East" time zones surfacing "east"/"est").
  'east', 'west', 'north', 'south', 'central', 'region', 'regions', 'zone',
  'zones', 'timezone', 'timezones', 'overlap', 'hours', 'remote', 'onsite',
  'hybrid', 'office', 'location', 'based', 'anywhere', 'global',
  // Contraction fragments left behind when an apostrophe splits a word
  // ("we'll" -> "we","ll") — never a real keyword.
  'll', 've', 're', 'don', 'doesn', 'didn', 'isn', 'aren', 'wasn', 'weren',
  'won', 'wouldn', 'couldn', 'shouldn', 'hasn', 'haven', 'hadn',
])

/**
 * Canonical display casing for known tech terms so a lowercase mention in the
 * posting ("rest", "graphql") surfaces as the real term ("REST", "GraphQL")
 * rather than a scruffy lowercase chip. Every value here must be the SAME
 * letters as its key (case-only), so it never changes keyword-matching results.
 */
const TECH_DISPLAY = new Map<string, string>([
  ['rest', 'REST'], ['api', 'API'], ['apis', 'APIs'], ['sql', 'SQL'],
  ['nosql', 'NoSQL'], ['aws', 'AWS'],
  ['css', 'CSS'], ['html', 'HTML'], ['ssr', 'SSR'], ['wcag', 'WCAG'],
  ['grpc', 'gRPC'], ['graphql', 'GraphQL'], ['typescript', 'TypeScript'],
  ['javascript', 'JavaScript'], ['nodejs', 'NodeJS'],
  ['postgres', 'Postgres'], ['postgresql', 'PostgreSQL'], ['redis', 'Redis'],
  ['kafka', 'Kafka'], ['docker', 'Docker'], ['kubernetes', 'Kubernetes'],
  ['python', 'Python'], ['react', 'React'], ['redux', 'Redux'],
  ['tailwind', 'Tailwind'],
  ['figma', 'Figma'], ['playwright', 'Playwright'], ['cypress', 'Cypress'],
  ['jest', 'Jest'], ['webpack', 'Webpack'], ['vite', 'Vite'],
  ['terraform', 'Terraform'], ['git', 'Git'], ['websockets', 'WebSockets'],
])

/** Common technology / capability terms worth preferring when capitalized. */
const TECH_HINTS = new Set([
  'react', 'typescript', 'javascript', 'node', 'nodejs', 'graphql', 'postgres',
  'postgresql', 'redux', 'next', 'nextjs', 'aws', 'docker', 'kubernetes',
  'python', 'go', 'rust', 'java', 'css', 'html', 'sass', 'tailwind', 'jest',
  'playwright', 'cypress', 'webpack', 'vite', 'rest', 'api', 'apis', 'sql',
  'nosql', 'redis', 'kafka', 'terraform', 'git', 'figma',
  'accessibility', 'wcag', 'ssr', 'microservices', 'grpc', 'websockets',
])

interface ScoredTerm {
  term: string
  score: number
}

/** Tokenize while preserving a normalized display form for each token. */
function tokenize(text: string): Array<{ lower: string; raw: string }> {
  const out: Array<{ lower: string; raw: string }> = []
  const re = /[A-Za-z][A-Za-z0-9+#.]*[A-Za-z0-9+#]|[A-Za-z]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const raw = m[0].replace(/\.+$/, '')
    const lower = raw.toLowerCase()
    if (lower.length < 2) continue
    out.push({ lower, raw })
  }
  return out
}

/**
 * Extract the top `limit` salient single-word + two-word terms from posting
 * text. Deterministic: term frequency, boosted for capitalized tech terms and
 * repeated bigrams; stopwords removed. Same input always yields the same list.
 *
 * `companyName` (e.g. "Northwind Labs") is tokenized and excluded so the
 * employer's own name never surfaces as a coverable keyword ("Northwind",
 * "Labs") — a resume can't be graded on repeating who is hiring.
 */
export function extractKeywords(
  postingText: string,
  limit = 15,
  companyName = '',
): string[] {
  const tokens = tokenize(postingText)

  // Employer-name fragments to exclude from keyword mining.
  const excluded = new Set<string>()
  for (const { lower } of tokenize(companyName)) excluded.add(lower)

  // --- Unigram term frequency + capitalization / tech boost ---
  const freq = new Map<string, number>()
  const capCount = new Map<string, number>()
  const display = new Map<string, string>() // canonical display form
  for (const { lower, raw } of tokens) {
    if (STOPWORDS.has(lower) || excluded.has(lower)) continue
    if (/^\d+$/.test(lower)) continue
    freq.set(lower, (freq.get(lower) ?? 0) + 1)
    const isCap = /^[A-Z]/.test(raw)
    if (isCap) capCount.set(lower, (capCount.get(lower) ?? 0) + 1)
    // Prefer a capitalized / original-cased display form when available.
    if (!display.has(lower) || (isCap && !/^[A-Z]/.test(display.get(lower)!))) {
      display.set(lower, raw)
    }
  }

  const unigrams: ScoredTerm[] = []
  for (const [lower, f] of freq) {
    let score = f
    if (capCount.get(lower)) score += 1.5 // proper noun / product name signal
    if (TECH_HINTS.has(lower.replace(/[.+#]/g, ''))) score += 2.5
    if (lower.length >= 6) score += 0.25
    const shown =
      TECH_DISPLAY.get(lower.replace(/[.+#]/g, '')) ?? display.get(lower) ?? lower
    unigrams.push({ term: shown, score })
  }

  // --- Bigrams: capture multi-word phrases like "design system" ---
  const bigramFreq = new Map<string, { count: number; display: string }>()
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i]
    const b = tokens[i + 1]
    if (STOPWORDS.has(a.lower) || STOPWORDS.has(b.lower)) continue
    if (excluded.has(a.lower) || excluded.has(b.lower)) continue
    if (/^\d+$/.test(a.lower) || /^\d+$/.test(b.lower)) continue
    const key = `${a.lower} ${b.lower}`
    const disp = `${a.raw} ${b.raw}`
    const cur = bigramFreq.get(key)
    if (cur) cur.count += 1
    else bigramFreq.set(key, { count: 1, display: disp })
  }
  const bigrams: ScoredTerm[] = []
  for (const [, { count, display: disp }] of bigramFreq) {
    if (count < 2) continue // only repeated phrases are salient
    bigrams.push({ term: disp, score: count * 2.2 })
  }

  // --- Merge, rank, then dedupe so bigrams absorb their constituent words ---
  const ranked = [...bigrams, ...unigrams].sort(
    (a, b) => b.score - a.score || a.term.localeCompare(b.term),
  )

  const result: string[] = []
  const chosenLower: string[] = []
  const isBigram = (s: string) => s.includes(' ')
  for (const { term } of ranked) {
    const k = term.toLowerCase()
    if (chosenLower.includes(k)) continue
    // Skip a unigram already contained in a chosen bigram.
    if (!isBigram(k) && chosenLower.some((c) => isBigram(c) && c.split(' ').includes(k)))
      continue
    // If adding a bigram, drop any already-chosen unigram it subsumes.
    if (isBigram(k)) {
      const words = new Set(k.split(' '))
      for (let i = result.length - 1; i >= 0; i--) {
        if (!isBigram(chosenLower[i]) && words.has(chosenLower[i])) {
          result.splice(i, 1)
          chosenLower.splice(i, 1)
        }
      }
    }
    result.push(term)
    chosenLower.push(k)
  }

  return result.slice(0, limit)
}

// ---------------------------------------------------------------------------
// Presence checks
// ---------------------------------------------------------------------------

/** Strip everything but digits (for tolerant phone matching). */
function digitsOnly(s: string): string {
  return s.replace(/\D+/g, '')
}

/** Whole-ish word/phrase containment, case-insensitive. */
function contains(haystackLower: string, needle: string): boolean {
  const n = needle.toLowerCase().trim()
  if (!n) return false
  const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(
    haystackLower,
  )
}

/** Strip everything but letters/digits, lowercased (for separator-tolerant
 *  matching so "Node.js" ≈ "NodeJS" and "Full-Stack" ≈ "Full Stack"). */
function collapse(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

/**
 * Does the CV contain this keyword? Strict word/phrase match first; falling
 * back to a punctuation/space-insensitive collapse so separator variants
 * ("Node.js" vs "NodeJS", "Full-Stack" vs "Full Stack") count as covered.
 * The collapse fallback is gated on length ≥ 6 so short terms can't match
 * inside unrelated words.
 */
function keywordCovered(
  haystackLower: string,
  haystackCollapsed: string,
  term: string,
): boolean {
  if (contains(haystackLower, term)) return true
  const t = collapse(term)
  return t.length >= 6 && haystackCollapsed.includes(t)
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/** Run the full ATS scan on a generated CV PDF. Returns the frozen AtsReport. */
export async function scanCv(input: ScanInput): Promise<AtsReport> {
  const { text, available, error } = await extractPdfText(input.pdfPath)
  // Collapse whitespace runs so matches survive pdftotext's -layout spacing
  // (e.g. a large heading extracts as "Alex     Morgan").
  const lower = text.replace(/\s+/g, ' ').toLowerCase()
  const collapsed = collapse(text)
  const extractedChars = text.trim().length

  const checks: AtsCheck[] = []

  // 1. Extraction non-empty ------------------------------------------------
  if (available) {
    checks.push({
      id: 'extraction',
      label: 'Resume text can be read by applicant tracking systems',
      passed: extractedChars > 0,
      detail:
        extractedChars > 0
          ? `${extractedChars.toLocaleString()} characters of selectable text found.`
          : 'No selectable text was found in the PDF.',
    })
  } else {
    checks.push({
      id: 'extraction',
      label: 'Resume text can be read by applicant tracking systems',
      passed: false,
      detail: `Could not check — ${error ?? 'pdftotext unavailable'}.`,
    })
  }

  // 2. No garbage glyphs ---------------------------------------------------
  const hasCid = /\(cid:/i.test(text)
  const hasReplacement = text.includes(REPLACEMENT_CHAR)
  checks.push({
    id: 'clean_glyphs',
    label: 'No broken or unreadable characters',
    passed: available ? !hasCid && !hasReplacement : false,
    detail: !available
      ? 'Could not check — text extraction unavailable.'
      : hasCid
        ? 'Found (cid:*) markers — some fonts did not embed readable text.'
        : hasReplacement
          ? 'Found replacement characters (�) in the text.'
          : 'All characters extracted cleanly.',
  })

  // 3. Email present -------------------------------------------------------
  const emailPresent = available && contains(lower, input.email)
  checks.push({
    id: 'email',
    label: 'Email address is machine-readable',
    passed: emailPresent,
    detail: emailPresent
      ? `Found "${input.email}" as plain text.`
      : `Could not find "${input.email}" in the extracted text.`,
  })

  // 4. Phone present (separator-tolerant) ----------------------------------
  const phone = (input.phone ?? '').trim()
  const phoneDigits = digitsOnly(phone)
  const textDigits = digitsOnly(text)
  const phonePresent =
    available && phoneDigits.length >= 7 && textDigits.includes(phoneDigits)
  checks.push({
    id: 'phone',
    label: 'Phone number is machine-readable',
    passed: phonePresent,
    detail: !phone
      ? 'No phone number on the profile to check.'
      : phonePresent
        ? `Found "${phone}" (digits match).`
        : `Could not find "${phone}" in the extracted text.`,
  })

  // 5. Name present --------------------------------------------------------
  const namePresent = available && contains(lower, input.fullName)
  checks.push({
    id: 'name',
    label: 'Your name is clearly present',
    passed: namePresent,
    detail: namePresent
      ? `Found "${input.fullName}".`
      : `Could not find "${input.fullName}" in the extracted text.`,
  })

  // Keyword coverage -------------------------------------------------------
  const terms = extractKeywords(input.postingText, 15, input.company ?? '')
  const keywords: AtsKeyword[] = terms.map((term) => {
    const inCv = available && keywordCovered(lower, collapsed, term)
    return { term, inPosting: true, inCv, covered: inCv }
  })

  const contact = { emailPresent, phonePresent }
  // Overall pass = all hard checks pass (keyword coverage is advisory).
  const passed = checks.every((c) => c.passed)

  return { passed, checks, contact, keywords, extractedChars }
}

// ---------------------------------------------------------------------------
// Derived readability score (UI helper — not stored on the frozen report)
// ---------------------------------------------------------------------------

/**
 * A 0-100 readability score derived from a report: parseability checks are
 * weighted heavily (they are pass/fail correctness), keyword coverage fills the
 * remainder. Deterministic, presentation-only.
 */
export function atsScore(report: AtsReport): number {
  const checks = report.checks ?? []
  const checkPass = checks.filter((c) => c.passed).length
  const checkRatio = checks.length ? checkPass / checks.length : 0

  const kws = report.keywords ?? []
  const covered = kws.filter((k) => k.covered).length
  const kwRatio = kws.length ? covered / kws.length : 1

  const score = checkRatio * 70 + kwRatio * 30
  return Math.round(score)
}
