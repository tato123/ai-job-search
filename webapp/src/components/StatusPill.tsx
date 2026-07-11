import { cn } from '~/lib/cn'

/**
 * Application status flow (SPEC §3/§4):
 *   draft -> downloaded -> applied -> interview | offer | rejected | no_response
 * Job-match statuses (new | shortlisted | dismissed | generated | applied) are
 * also supported so the same pill works on the feed.
 * Muted pastel backgrounds with darker text per SPEC §7. Labels are
 * non-technical and human ("No response", not "no_response").
 */
export type ApplicationStatus =
  | 'draft'
  | 'downloaded'
  | 'applied'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'no_response'

export type MatchStatus =
  | 'new'
  | 'shortlisted'
  | 'dismissed'
  | 'generated'
  | 'applied'

export type AnyStatus = ApplicationStatus | MatchStatus

const config: Record<AnyStatus, { label: string; className: string }> = {
  // Match statuses
  new: { label: 'New', className: 'bg-sky-50 text-sky-700' },
  shortlisted: { label: 'Shortlisted', className: 'bg-indigo-50 text-indigo-700' },
  dismissed: { label: 'Dismissed', className: 'bg-zinc-100 text-zinc-500' },
  generated: { label: 'Application ready', className: 'bg-violet-50 text-violet-700' },
  // Application statuses
  draft: { label: 'Draft', className: 'bg-zinc-100 text-zinc-600' },
  downloaded: { label: 'Downloaded', className: 'bg-sky-50 text-sky-700' },
  applied: { label: 'Applied', className: 'bg-blue-50 text-blue-700' },
  interview: { label: 'Interview', className: 'bg-amber-50 text-amber-700' },
  offer: { label: 'Offer', className: 'bg-emerald-50 text-emerald-700' },
  rejected: { label: 'Not selected', className: 'bg-rose-50 text-rose-700' },
  no_response: { label: 'No response', className: 'bg-zinc-100 text-zinc-500' },
}

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  'draft',
  'downloaded',
  'applied',
  'interview',
  'offer',
  'rejected',
  'no_response',
]

export function statusLabel(status: AnyStatus): string {
  return config[status]?.label ?? status
}

export function StatusPill({
  status,
  className,
}: {
  status: AnyStatus
  className?: string
}) {
  const c = config[status] ?? { label: status, className: 'bg-zinc-100 text-zinc-600' }
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        c.className,
        className,
      )}
    >
      {c.label}
    </span>
  )
}
