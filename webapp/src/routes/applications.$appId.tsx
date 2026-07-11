import { useState } from 'react'
import { createFileRoute, useRouter, Link } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import {
  FileText,
  ArrowLeft,
  Download,
  CheckCircle2,
  XCircle,
  Sparkles,
  ShieldCheck,
  BadgeCheck,
  CircleSlash,
  Send,
} from 'lucide-react'
import {
  PageHeader,
  Card,
  CardBody,
  Button,
  Badge,
  StatusPill,
} from '~/components'
import type { AtsReport } from '~/server/db/schema'
import { getApplication, markApplied } from '~/server/generate/actions'

export const Route = createFileRoute('/applications/$appId')({
  loader: ({ params }) => getApplication({ data: { appId: Number(params.appId) } }),
  component: ApplicationDetailPage,
})

// ---------------------------------------------------------------------------
// Readability score (mirrors server/ats/scan atsScore — pure, no node imports)
// ---------------------------------------------------------------------------

function readabilityScore(report: AtsReport): number {
  const checks = report.checks ?? []
  const checkRatio = checks.length
    ? checks.filter((c) => c.passed).length / checks.length
    : 0
  const kws = report.keywords ?? []
  const kwRatio = kws.length ? kws.filter((k) => k.covered).length / kws.length : 1
  return Math.round(checkRatio * 70 + kwRatio * 30)
}

function scoreColor(score: number): string {
  if (score >= 80) return 'text-score-strong'
  if (score >= 55) return 'text-score-moderate'
  return 'text-score-weak'
}

// ---------------------------------------------------------------------------
// Document preview panel
// ---------------------------------------------------------------------------

function DocPreview({
  title,
  pdfUrl,
  downloadName,
  available,
}: {
  title: string
  pdfUrl: string
  downloadName: string
  available: boolean
}) {
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-800">
          <FileText className="h-4 w-4 text-accent" />
          {title}
        </h3>
        {available && (
          <a href={pdfUrl} download={downloadName}>
            <Button variant="secondary" size="sm" leftIcon={<Download className="h-4 w-4" />}>
              Download
            </Button>
          </a>
        )}
      </div>
      {available ? (
        <iframe
          title={title}
          // Hide the browser's dark PDF toolbar + thumbnail rail and fit the
          // page to the card width so the document is actually readable inline.
          src={`${pdfUrl}#toolbar=0&navpanes=0&view=FitH`}
          className="h-[560px] w-full rounded-b-card bg-zinc-100"
        />
      ) : (
        <div className="flex h-[560px] items-center justify-center rounded-b-card bg-zinc-50 text-sm text-zinc-400">
          This document isn't available.
        </div>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// ATS report card
// ---------------------------------------------------------------------------

function AtsReportCard({ report }: { report: AtsReport }) {
  const score = readabilityScore(report)
  const covered = (report.keywords ?? []).filter((k) => k.covered).length
  const total = (report.keywords ?? []).length

  return (
    <Card>
      <CardBody>
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
              <ShieldCheck className="h-5 w-5 text-accent" />
              Applicant tracking check
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              How cleanly your resume reads to the software employers use to screen applications.
            </p>
          </div>
          <div className="text-right">
            <div className={`text-3xl font-bold tabular-nums ${scoreColor(score)}`}>
              {score}
              <span className="text-base font-medium text-zinc-400">/100</span>
            </div>
            <div className="text-xs text-zinc-400">readability</div>
          </div>
        </div>

        {/* Parseability checks */}
        <div className="space-y-2.5">
          {(report.checks ?? []).map((check) => (
            <div key={check.id} className="flex items-start gap-3">
              {check.passed ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-score-strong" />
              ) : (
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-score-weak" />
              )}
              <div>
                <div className="text-sm font-medium text-zinc-800">{check.label}</div>
                {check.detail && (
                  <div className="text-xs text-zinc-500">{check.detail}</div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Keyword coverage */}
        {total > 0 && (
          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-800">
                Keywords from the posting
              </h3>
              <span className="text-xs text-zinc-500">
                {covered} of {total} covered
              </span>
            </div>
            <p className="mb-3 text-xs text-zinc-400">
              Terms this job emphasizes, and whether they appear in your resume. Missing ones
              are only worth adding if they're genuinely true for you.
            </p>
            <div className="flex flex-wrap gap-2">
              {(report.keywords ?? []).map((kw) => (
                <Badge
                  key={kw.term}
                  tone={kw.covered ? 'strong' : 'neutral'}
                  icon={
                    kw.covered ? (
                      <BadgeCheck className="h-3 w-3" />
                    ) : (
                      <CircleSlash className="h-3 w-3" />
                    )
                  }
                >
                  {kw.term}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function ApplicationDetailPage() {
  const data = Route.useLoaderData()
  const router = useRouter()
  const mark = useServerFn(markApplied)
  const [marking, setMarking] = useState(false)

  if (!data.application) {
    return (
      <>
        <PageHeader title="Your application" />
        <Card>
          <CardBody className="flex flex-col items-center gap-4 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
              <FileText className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-900">
                We couldn't find this application
              </h3>
              <p className="mt-1 text-sm text-zinc-500">
                It may have been removed. Your other applications are in the tracker.
              </p>
            </div>
            <Link to="/applications">
              <Button variant="secondary" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Go to tracker
              </Button>
            </Link>
          </CardBody>
        </Card>
      </>
    )
  }

  const { application, job, files } = data
  const appId = application.id
  const fileUrl = (name: string) => `/api/files/${appId}/${name}`
  const companyShort = job?.company ?? 'application'
  const isApplied = ['applied', 'interview', 'offer', 'rejected', 'no_response'].includes(
    application.status,
  )

  async function handleMarkApplied() {
    setMarking(true)
    try {
      await mark({ data: { appId } })
      await router.invalidate()
    } finally {
      setMarking(false)
    }
  }

  return (
    <>
      <div className="mb-6">
        <Link
          to="/applications"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to tracker
        </Link>
      </div>

      <PageHeader
        title={job ? job.title : 'Your application'}
        description={job ? `${job.company}${job.location ? ` · ${job.location}` : ''}` : undefined}
        actions={
          <div className="flex items-center gap-3">
            <StatusPill status={application.status} />
            {!isApplied && (
              <Button
                leftIcon={<Send className="h-4 w-4" />}
                onClick={handleMarkApplied}
                disabled={marking}
              >
                {marking ? 'Saving…' : 'Mark as applied'}
              </Button>
            )}
          </div>
        }
      />

      {/* Document previews */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DocPreview
          title="Tailored resume"
          pdfUrl={fileUrl('cv.pdf')}
          downloadName={`${companyShort}-resume.pdf`}
          available={files.cvPdf}
        />
        <DocPreview
          title="Cover letter"
          pdfUrl={fileUrl('letter.pdf')}
          downloadName={`${companyShort}-cover-letter.pdf`}
          available={files.letterPdf}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Tailoring notes */}
        <div className="lg:col-span-1">
          <Card>
            <CardBody>
              <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-zinc-900">
                <Sparkles className="h-5 w-5 text-accent" />
                What we emphasized
              </h2>
              <p className="mb-4 text-sm text-zinc-500">
                The choices made to tailor your resume for this role.
              </p>
              {application.tailoringNotes.length > 0 ? (
                <ul className="space-y-3">
                  {application.tailoringNotes.map((note, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm text-zinc-700">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                      {note}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-zinc-400">No tailoring notes were recorded.</p>
              )}
            </CardBody>
          </Card>
        </div>

        {/* ATS report */}
        <div className="lg:col-span-2">
          {application.atsReport ? (
            <AtsReportCard report={application.atsReport} />
          ) : (
            <Card>
              <CardBody className="py-12 text-center text-sm text-zinc-400">
                No readability check is available for this application.
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}
