import { useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  Search,
  Sparkles,
  Star,
  Send,
  MapPin,
  Wifi,
  Banknote,
  CalendarClock,
  Bookmark,
  BookmarkCheck,
  X,
  RotateCcw,
  ArrowRight,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react'
import {
  PageHeader,
  EmptyState,
  Button,
  Card,
  Badge,
  ScoreBadge,
  StatusPill,
} from '~/components'
import { cn } from '~/lib/cn'
import { getFeedData, setMatchStatus, type FeedJob } from '~/server/jobs/feed'
import { scanNow, type ScanCounts } from '~/server/jobs/scan'
import type { MatchVerdict } from '~/server/db/schema'

export const Route = createFileRoute('/')({
  loader: async () => getFeedData(),
  component: FeedPage,
})

// ---------------------------------------------------------------------------
// Presentation helpers (non-technical language per SPEC §7)
// ---------------------------------------------------------------------------

const VERDICT_LABEL: Record<MatchVerdict, string> = {
  strong: 'Great fit',
  good: 'Good fit',
  moderate: 'Worth a look',
  weak: 'Not a fit',
}

function verdictClasses(verdict: MatchVerdict): string {
  switch (verdict) {
    case 'strong':
      return 'text-score-strong'
    case 'good':
      return 'text-emerald-600'
    case 'moderate':
      return 'text-score-moderate'
    case 'weak':
      return 'text-zinc-500'
  }
}

/** Whole-day difference between a YYYY-MM-DD date and today (local midnight). */
function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null
  const target = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(target.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

/** Friendly "posted" line, e.g. "Posted 3 days ago". */
function postedLabel(dateStr: string | null): string | null {
  const diff = daysUntil(dateStr)
  if (diff === null) return null
  const ago = -diff
  if (ago < 0) return null
  if (ago === 0) return 'Posted today'
  if (ago === 1) return 'Posted yesterday'
  if (ago < 7) return `Posted ${ago} days ago`
  if (ago < 14) return 'Posted last week'
  const weeks = Math.round(ago / 7)
  return `Posted ${weeks} weeks ago`
}

/** Statuses a user can set from the feed via triage actions. */
type TriageStatus = 'new' | 'shortlisted' | 'dismissed'

type Filter = 'all' | 'new' | 'shortlisted' | 'dismissed'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'shortlisted', label: 'Shortlisted' },
  { id: 'dismissed', label: 'Dismissed' },
]

function matchesFilter(job: FeedJob, filter: Filter): boolean {
  switch (filter) {
    case 'all':
      return job.status !== 'dismissed'
    case 'new':
      return job.status === 'new'
    case 'shortlisted':
      return job.status === 'shortlisted'
    case 'dismissed':
      return job.status === 'dismissed'
  }
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function FeedPage() {
  const data = Route.useLoaderData()
  const router = useRouter()

  const [filter, setFilter] = useState<Filter>('all')
  const [scanning, setScanning] = useState(false)
  const [scanResult, setScanResult] = useState<ScanCounts | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const [pendingId, setPendingId] = useState<number | null>(null)

  const firstRun = !data.hasProfile && data.jobs.length === 0

  async function handleScan() {
    setScanning(true)
    setScanError(null)
    setScanResult(null)
    try {
      const result = await scanNow()
      setScanResult(result)
      await router.invalidate()
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Something went wrong during the scan.',
      )
    } finally {
      setScanning(false)
    }
  }

  async function handleStatus(jobId: number, status: TriageStatus) {
    setPendingId(jobId)
    try {
      await setMatchStatus({ data: { jobId, status } })
      await router.invalidate()
    } finally {
      setPendingId(null)
    }
  }

  const scanButton = (
    <Button
      onClick={handleScan}
      disabled={scanning}
      leftIcon={
        scanning ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Search className="h-4 w-4" />
        )
      }
    >
      {scanning ? 'Scanning…' : 'Scan for new jobs'}
    </Button>
  )

  return (
    <>
      <PageHeader
        title="Job Feed"
        description="Jobs matched to your profile, sorted by how well they fit."
        actions={scanButton}
      />

      {scanResult ? (
        <ScanNotice
          result={scanResult}
          onDismiss={() => setScanResult(null)}
        />
      ) : null}
      {scanError ? (
        <ErrorNotice message={scanError} onDismiss={() => setScanError(null)} />
      ) : null}

      {firstRun ? (
        <EmptyState
          icon={Search}
          title="Let's find jobs that fit you"
          description="Upload your resume so we can understand your experience, then scan for jobs matched to your profile."
          action={
            <Link to="/profile">
              <Button variant="primary">Upload your resume</Button>
            </Link>
          }
        />
      ) : data.jobs.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No jobs yet"
          description="Your profile is ready. Scan the job portal to pull in matches sorted by how well they fit you."
          action={scanButton}
        />
      ) : (
        <>
          <StatsRow
            newJobs={data.stats.newJobs}
            strongFits={data.stats.strongFits}
            inFlight={data.stats.inFlight}
          />

          <FilterTabs
            filter={filter}
            onChange={setFilter}
            counts={{
              all: data.jobs.filter((j) => j.status !== 'dismissed').length,
              new: data.jobs.filter((j) => j.status === 'new').length,
              shortlisted: data.jobs.filter((j) => j.status === 'shortlisted')
                .length,
              dismissed: data.jobs.filter((j) => j.status === 'dismissed').length,
            }}
          />

          <FilteredList
            jobs={data.jobs.filter((j) => matchesFilter(j, filter))}
            filter={filter}
            pendingId={pendingId}
            onStatus={handleStatus}
          />
        </>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Scan result / error banners
// ---------------------------------------------------------------------------

function ScanNotice({
  result,
  onDismiss,
}: {
  result: ScanCounts
  onDismiss: () => void
}) {
  const headline =
    result.added > 0
      ? `Added ${result.added} new ${result.added === 1 ? 'job' : 'jobs'} to your feed.`
      : 'Your feed is up to date — no new jobs this time.'
  return (
    <div className="mb-6 flex items-start gap-3 rounded-card border border-emerald-200 bg-emerald-50 px-4 py-3">
      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
      <div className="flex-1 text-sm">
        <p className="font-medium text-emerald-900">{headline}</p>
        <p className="mt-0.5 text-emerald-700">
          Checked {result.found} {result.found === 1 ? 'posting' : 'postings'} ·{' '}
          {result.strongFits} great {result.strongFits === 1 ? 'fit' : 'fits'} on
          your feed.
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded-md p-1 text-emerald-500 transition-colors hover:bg-emerald-100 hover:text-emerald-700"
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

function ErrorNotice({
  message,
  onDismiss,
}: {
  message: string
  onDismiss: () => void
}) {
  return (
    <div className="mb-6 flex items-start gap-3 rounded-card border border-red-200 bg-red-50 px-4 py-3">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
      <div className="flex-1 text-sm">
        <p className="font-medium text-red-900">The scan couldn't finish</p>
        <p className="mt-0.5 break-words text-red-700">{message}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded-md p-1 text-red-400 transition-colors hover:bg-red-100 hover:text-red-600"
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

function StatsRow({
  newJobs,
  strongFits,
  inFlight,
}: {
  newJobs: number
  strongFits: number
  inFlight: number
}) {
  const stats = [
    {
      label: 'New to review',
      value: newJobs,
      icon: Sparkles,
      tone: 'text-sky-600 bg-sky-50',
    },
    {
      label: 'Great fits',
      value: strongFits,
      icon: Star,
      tone: 'text-score-strong bg-score-strong-bg',
    },
    {
      label: 'Applications in flight',
      value: inFlight,
      icon: Send,
      tone: 'text-accent bg-accent-soft',
    },
  ]
  return (
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
      {stats.map((s) => (
        <Card key={s.label}>
          <div className="flex items-center gap-4 p-5">
            <div
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-full',
                s.tone,
              )}
            >
              <s.icon className="h-5 w-5" strokeWidth={1.9} />
            </div>
            <div>
              <div className="text-2xl font-semibold tabular-nums text-zinc-900">
                {s.value}
              </div>
              <div className="text-sm text-zinc-500">{s.label}</div>
            </div>
          </div>
        </Card>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Filter tabs
// ---------------------------------------------------------------------------

function FilterTabs({
  filter,
  onChange,
  counts,
}: {
  filter: Filter
  onChange: (f: Filter) => void
  counts: Record<Filter, number>
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-1.5">
      {FILTERS.map((f) => {
        const active = f.id === filter
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => onChange(f.id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors',
              active
                ? 'bg-accent text-white'
                : 'bg-white text-zinc-600 border border-border hover:bg-zinc-50',
            )}
          >
            {f.label}
            <span
              className={cn(
                'rounded-full px-1.5 py-0.5 text-xs tabular-nums',
                active ? 'bg-white/20 text-white' : 'bg-zinc-100 text-zinc-500',
              )}
            >
              {counts[f.id]}
            </span>
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Job list + cards
// ---------------------------------------------------------------------------

function FilteredList({
  jobs,
  filter,
  pendingId,
  onStatus,
}: {
  jobs: FeedJob[]
  filter: Filter
  pendingId: number | null
  onStatus: (jobId: number, status: TriageStatus) => void
}) {
  if (jobs.length === 0) {
    const copy: Record<Filter, { title: string; description: string }> = {
      all: {
        title: 'No active jobs',
        description: 'Scan for new jobs to fill your feed.',
      },
      new: {
        title: 'Nothing new to review',
        description: 'You’ve triaged every new job. Scan again to find more.',
      },
      shortlisted: {
        title: 'No shortlisted jobs yet',
        description:
          'Shortlist the roles you’re excited about and they’ll gather here.',
      },
      dismissed: {
        title: 'Nothing dismissed',
        description: 'Jobs you dismiss will move here, in case you change your mind.',
      },
    }
    return (
      <EmptyState
        icon={filter === 'shortlisted' ? Bookmark : Sparkles}
        title={copy[filter].title}
        description={copy[filter].description}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {jobs.map((job) => (
        <JobCard
          key={job.jobId}
          job={job}
          pending={pendingId === job.jobId}
          onStatus={onStatus}
        />
      ))}
    </div>
  )
}

function JobCard({
  job,
  pending,
  onStatus,
}: {
  job: FeedJob
  pending: boolean
  onStatus: (jobId: number, status: TriageStatus) => void
}) {
  const dismissed = job.status === 'dismissed'
  // A job with a generated/sent application is already actioned — offering
  // Shortlist/Dismiss on it is contradictory, so we lead with the detail CTA.
  const actioned = job.status === 'generated' || job.status === 'applied'
  const deadlineDays = daysUntil(job.deadline)
  const urgent =
    deadlineDays !== null && deadlineDays >= 0 && deadlineDays < 7
  const posted = postedLabel(job.postedAt)

  const metaItems: { icon: typeof MapPin; text: string }[] = []
  if (job.remote) metaItems.push({ icon: Wifi, text: 'Remote' })
  if (job.location) metaItems.push({ icon: MapPin, text: job.location })
  if (job.salary) metaItems.push({ icon: Banknote, text: job.salary })

  return (
    <Card
      className={cn(
        'transition-shadow hover:shadow-md hover:shadow-zinc-200/60',
        dismissed && 'opacity-70',
      )}
    >
      <div className="flex flex-col gap-4 p-card sm:flex-row sm:gap-5">
        {/* Score */}
        <div className="flex shrink-0 flex-row items-center gap-3 sm:w-24 sm:flex-col sm:items-center sm:gap-1.5">
          <ScoreBadge score={job.overall} size="lg" />
          <span
            className={cn(
              'text-xs font-semibold sm:text-center',
              verdictClasses(job.verdict),
            )}
          >
            {VERDICT_LABEL[job.verdict]}
          </span>
        </div>

        {/* Body */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-zinc-500">
                {job.company}
              </div>
              <h3 className="mt-0.5 text-lg font-semibold leading-snug text-zinc-900">
                {job.title}
              </h3>
            </div>
            {job.status !== 'new' ? <StatusPill status={job.status} /> : null}
          </div>

          {/* Meta line */}
          {metaItems.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-500">
              {metaItems.map((m, i) => (
                <span key={i} className="inline-flex items-center gap-1.5">
                  <m.icon className="h-3.5 w-3.5" />
                  {m.text}
                </span>
              ))}
            </div>
          ) : null}

          {/* Deadline + posted */}
          {(urgent || posted) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {urgent ? (
                <Badge tone="weak" icon={<CalendarClock className="h-3.5 w-3.5" />}>
                  {deadlineDays === 0
                    ? 'Closes today'
                    : `Closes in ${deadlineDays} ${deadlineDays === 1 ? 'day' : 'days'}`}
                </Badge>
              ) : null}
              {posted ? (
                <span className="text-xs text-zinc-400">{posted}</span>
              ) : null}
            </div>
          )}

          {/* Strengths + gap chips */}
          {(job.strengths.length > 0 || job.gaps.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {job.strengths.slice(0, 2).map((s, i) => (
                <Badge key={`s-${i}`} tone="strong">
                  {clip(s)}
                </Badge>
              ))}
              {job.gaps.slice(0, 1).map((g, i) => (
                <Badge key={`g-${i}`} tone="moderate">
                  {clip(g)}
                </Badge>
              ))}
            </div>
          )}

          {/* Actions */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {dismissed ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() => onStatus(job.jobId, 'new')}
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              >
                Restore
              </Button>
            ) : actioned ? null : (
              <>
                <Button
                  size="sm"
                  variant={job.status === 'shortlisted' ? 'primary' : 'secondary'}
                  disabled={pending}
                  onClick={() =>
                    onStatus(
                      job.jobId,
                      job.status === 'shortlisted' ? 'new' : 'shortlisted',
                    )
                  }
                  leftIcon={
                    job.status === 'shortlisted' ? (
                      <BookmarkCheck className="h-3.5 w-3.5" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {job.status === 'shortlisted' ? 'Shortlisted' : 'Shortlist'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => onStatus(job.jobId, 'dismissed')}
                  leftIcon={<X className="h-3.5 w-3.5" />}
                >
                  Dismiss
                </Button>
              </>
            )}
            <Link to="/jobs/$jobId" params={{ jobId: String(job.jobId) }}>
              <Button
                size="sm"
                variant={actioned ? 'primary' : 'ghost'}
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                {actioned ? 'View application' : 'View details'}
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </Card>
  )
}

/** Trim an advisor sentence down to a chip-sized phrase. */
function clip(text: string, max = 68): string {
  const t = text.trim()
  if (t.length <= max) return t
  return `${t.slice(0, max - 1).trimEnd()}…`
}
