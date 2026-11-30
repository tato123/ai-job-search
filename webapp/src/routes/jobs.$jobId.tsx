import { useState } from 'react'
import { createFileRoute, useNavigate, Link } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import {
  Briefcase,
  MapPin,
  Building2,
  Wallet,
  CalendarClock,
  ArrowLeft,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  Loader2,
  AlertCircle,
  ThumbsUp,
  AlertTriangle,
} from 'lucide-react'
import {
  PageHeader,
  Card,
  CardBody,
  Button,
  ScoreBadge,
  scoreTone,
  StatusPill,
} from '~/components'
import { getJobDetail, generateApp } from '~/server/generate/actions'
import type { JobDetailMatch } from '~/server/generate/actions'

export const Route = createFileRoute('/jobs/$jobId')({
  loader: ({ params }) => getJobDetail({ data: { jobId: Number(params.jobId) } }),
  component: JobDetailPage,
})

// ---------------------------------------------------------------------------
// Score breakdown
// ---------------------------------------------------------------------------

const DIMENSIONS: Array<{ key: keyof NonNullable<JobDetailMatch['scores']>; label: string; hint: string }> = [
  { key: 'technical', label: 'Skills match', hint: 'How well your skills line up with the posting' },
  { key: 'experience', label: 'Experience match', hint: 'How closely your background fits the work' },
  { key: 'logistics', label: 'Location & logistics', hint: 'Location, remote, and practical fit' },
  { key: 'career', label: 'Career direction', hint: 'Alignment with the roles you are targeting' },
]

const barColor: Record<'strong' | 'moderate' | 'weak', string> = {
  strong: 'bg-score-strong',
  moderate: 'bg-score-moderate',
  weak: 'bg-score-weak',
}

function ScoreBar({ label, hint, value }: { label: string; hint: string; value: number }) {
  const tone = scoreTone(value)
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium text-zinc-800">{label}</span>
        <span className="text-sm font-semibold tabular-nums text-zinc-700">{value}</span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-zinc-100">
        <div
          className={`h-full rounded-full ${barColor[tone]}`}
          style={{ width: `${Math.max(4, Math.min(100, value))}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-zinc-400">{hint}</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Generate progress
// ---------------------------------------------------------------------------

const GENERATE_STEPS = [
  'Tailoring your resume',
  'Writing your cover letter',
  'Creating PDFs',
  'Checking it reads cleanly to hiring software',
]

function GenerateProgress({ activeStep, done }: { activeStep: number; done: boolean }) {
  return (
    <ul className="space-y-3">
      {GENERATE_STEPS.map((label, i) => {
        const complete = done || i < activeStep
        const active = !done && i === activeStep
        return (
          <li key={label} className="flex items-center gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center">
              {complete ? (
                <CheckCircle2 className="h-5 w-5 text-score-strong" />
              ) : active ? (
                <Loader2 className="h-5 w-5 animate-spin text-accent" />
              ) : (
                <span className="h-2.5 w-2.5 rounded-full bg-zinc-200" />
              )}
            </span>
            <span
              className={
                complete
                  ? 'text-sm text-zinc-500'
                  : active
                    ? 'text-sm font-medium text-zinc-900'
                    : 'text-sm text-zinc-400'
              }
            >
              {label}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function JobDetailPage() {
  const data = Route.useLoaderData()
  const navigate = useNavigate()
  const generate = useServerFn(generateApp)

  const [phase, setPhase] = useState<'idle' | 'running' | 'error'>('idle')
  const [activeStep, setActiveStep] = useState(0)
  const [error, setError] = useState<string | null>(null)

  if (!data.job) {
    return (
      <>
        <PageHeader title="Job details" />
        <Card>
          <CardBody className="flex flex-col items-center gap-4 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
              <Briefcase className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-900">We couldn't find this job</h3>
              <p className="mt-1 text-sm text-zinc-500">
                It may have been removed. Head back to your job feed to keep looking.
              </p>
            </div>
            <Link to="/">
              <Button variant="secondary" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Back to jobs
              </Button>
            </Link>
          </CardBody>
        </Card>
      </>
    )
  }

  const { job, match, applicationId } = data
  const jobId = job.id

  async function handleGenerate() {
    setPhase('running')
    setError(null)
    setActiveStep(0)
    // Advance the visible steps on a gentle cadence while the pipeline runs.
    // The final navigation happens on real completion, not on the timer.
    const timers: ReturnType<typeof setTimeout>[] = []
    for (let i = 1; i < GENERATE_STEPS.length; i++) {
      timers.push(setTimeout(() => setActiveStep(i), i * 1100))
    }
    try {
      const res = await generate({ data: { jobId } })
      timers.forEach(clearTimeout)
      setActiveStep(GENERATE_STEPS.length)
      // Small beat so the completed checklist is visible, then navigate.
      setTimeout(() => {
        navigate({ to: '/applications/$appId', params: { appId: String(res.appId) } })
      }, 450)
    } catch (err) {
      timers.forEach(clearTimeout)
      setPhase('error')
      setError(err instanceof Error ? err.message : 'Something went wrong while generating your application.')
    }
  }

  const alreadyGenerated = applicationId != null

  return (
    <>
      <div className="mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to jobs
        </Link>
      </div>

      <PageHeader
        title={job.title}
        description={job.company}
        actions={
          match ? <ScoreBadge score={match.overall} size="lg" /> : undefined
        }
      />

      {/* Meta row */}
      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-zinc-600">
        <span className="inline-flex items-center gap-1.5">
          <Building2 className="h-4 w-4 text-zinc-400" />
          {job.company}
        </span>
        {(job.location || job.remote) && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-zinc-400" />
            {job.remote ? (job.location ? `${job.location} · Remote` : 'Remote') : job.location}
          </span>
        )}
        {job.salary && (
          <span className="inline-flex items-center gap-1.5">
            <Wallet className="h-4 w-4 text-zinc-400" />
            {job.salary}
          </span>
        )}
        {job.deadline && (
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4 text-zinc-400" />
            Apply by {job.deadline}
          </span>
        )}
        {match && <StatusPill status={match.status} />}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: posting + strengths/gaps (one continuous column so the
            right rail's height never leaves a dead gap under the posting) */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardBody>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
                  About this role
                </h2>
                {job.url && (
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-accent hover:text-accent-hover"
                  >
                    Original posting <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-700">
                {job.description || 'No description was provided for this posting.'}
              </div>
            </CardBody>
          </Card>

          {/* Strengths & gaps */}
          {match && (match.strengths.length > 0 || match.gaps.length > 0) && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {match.strengths.length > 0 && (
                <Card>
                  <CardBody>
                    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-800">
                      <ThumbsUp className="h-4 w-4 text-score-strong" />
                      What's working in your favor
                    </h2>
                    <ul className="space-y-2">
                      {match.strengths.map((s, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-zinc-700">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-score-strong" />
                          {s}
                        </li>
                      ))}
                    </ul>
                  </CardBody>
                </Card>
              )}
              {match.gaps.length > 0 && (
                <Card>
                  <CardBody>
                    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-800">
                      <AlertTriangle className="h-4 w-4 text-score-moderate" />
                      Worth a closer look
                    </h2>
                    <ul className="space-y-2">
                      {match.gaps.map((g, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-zinc-700">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-score-moderate" />
                          {g}
                        </li>
                      ))}
                    </ul>
                  </CardBody>
                </Card>
              )}
            </div>
          )}
        </div>

        {/* Right: match + generate */}
        <div className="space-y-6">
          {match && (
            <Card>
              <CardBody>
                <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-zinc-500">
                  Why this is a match
                </h2>
                <div className="space-y-4">
                  {DIMENSIONS.map((d) => (
                    <ScoreBar
                      key={d.key}
                      label={d.label}
                      hint={d.hint}
                      value={match.scores ? match.scores[d.key] : 0}
                    />
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardBody>
              {phase === 'running' ? (
                <>
                  <h2 className="mb-1 text-base font-semibold text-zinc-900">
                    Building your application
                  </h2>
                  <p className="mb-5 text-sm text-zinc-500">
                    This takes a few seconds. Hang tight.
                  </p>
                  <GenerateProgress activeStep={activeStep} done={activeStep >= GENERATE_STEPS.length} />
                </>
              ) : alreadyGenerated ? (
                <div className="text-center">
                  <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-score-strong-bg text-score-strong">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <h2 className="text-base font-semibold text-zinc-900">
                    Application ready
                  </h2>
                  <p className="mt-1 mb-4 text-sm text-zinc-500">
                    Your tailored resume and cover letter are ready to review.
                  </p>
                  <Link
                    to="/applications/$appId"
                    params={{ appId: String(applicationId) }}
                    className="block"
                  >
                    <Button className="w-full">View application</Button>
                  </Link>
                </div>
              ) : (
                <>
                  <h2 className="mb-1 text-base font-semibold text-zinc-900">
                    Ready to apply?
                  </h2>
                  <p className="mb-4 text-sm text-zinc-500">
                    We'll tailor your resume and write a cover letter for this role, then check
                    that they read cleanly to applicant tracking systems.
                  </p>
                  <Button
                    className="w-full"
                    leftIcon={<Sparkles className="h-4 w-4" />}
                    onClick={handleGenerate}
                  >
                    Generate application
                  </Button>
                  {phase === 'error' && error && (
                    <div className="mt-4 flex items-start gap-2 rounded-lg bg-score-weak-bg p-3 text-sm text-score-weak">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}
                </>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  )
}
