import { useEffect, useRef, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { ChevronDown, FolderKanban, ExternalLink } from 'lucide-react'
import {
  PageHeader,
  EmptyState,
  Button,
  APPLICATION_STATUSES,
  statusLabel,
  type ApplicationStatus,
} from '~/components'
import { cn } from '~/lib/cn'
import {
  listApplications,
  updateApplicationStatus,
  updateApplicationNotes,
  type TrackerRow,
} from '~/server/tracker/queries'

export const Route = createFileRoute('/applications/')({
  component: ApplicationsPage,
  loader: () => listApplications(),
})

function ApplicationsPage() {
  const loaded = Route.useLoaderData()
  const router = useRouter()

  // Local mirror of the loader data so inline edits feel instant while the
  // server round-trips. Re-syncs whenever the loader re-runs.
  const [rows, setRows] = useState<TrackerRow[]>(loaded)
  useEffect(() => {
    setRows(loaded)
  }, [loaded])

  async function onStatusChange(id: number, status: ApplicationStatus) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)))
    await updateApplicationStatus({ data: { id, status } })
    router.invalidate()
  }

  async function onNotesChange(id: number, notes: string) {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, notes: notes.trim() || null } : r)),
    )
    await updateApplicationNotes({ data: { id, notes } })
    router.invalidate()
  }

  if (rows.length === 0) {
    return (
      <>
        <PageHeader
          title="Applications"
          description="Every application you've generated, with its current status."
        />
        <EmptyState
          icon={FolderKanban}
          title="No applications yet"
          description="Pick a job from your feed and generate a tailored CV and cover letter. It will show up here so you can track its progress."
          action={
            <Button variant="primary" onClick={() => router.navigate({ to: '/' })}>
              Browse your job feed
            </Button>
          }
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Applications"
        description="Every application you've generated, with its current status."
        actions={
          <Button variant="secondary" onClick={() => router.navigate({ to: '/' })}>
            Find more jobs
          </Button>
        }
      />

      <SummaryChips rows={rows} />

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <Th>Company</Th>
                <Th>Role</Th>
                <Th>Status</Th>
                <Th>Applied</Th>
                <Th>Last update</Th>
                <Th className="min-w-[220px]">Notes</Th>
                <Th className="w-px whitespace-nowrap text-right">View</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-border last:border-0 align-top hover:bg-zinc-50/60"
                >
                  <Td className="font-medium text-zinc-900">{row.company}</Td>
                  <Td className="text-zinc-700">
                    {row.title}
                    {row.location ? (
                      <span className="mt-0.5 block text-xs text-zinc-400">
                        {row.location}
                      </span>
                    ) : null}
                  </Td>
                  <Td>
                    <StatusSelect
                      value={row.status}
                      onChange={(s) => onStatusChange(row.id, s)}
                    />
                  </Td>
                  <Td className="whitespace-nowrap text-zinc-500">
                    {formatDate(row.createdAt)}
                  </Td>
                  <Td className="whitespace-nowrap text-zinc-500">
                    {formatDate(row.updatedAt)}
                  </Td>
                  <Td>
                    <NotesCell
                      value={row.notes}
                      onSave={(notes) => onNotesChange(row.id, notes)}
                    />
                  </Td>
                  <Td className="text-right">
                    <Link
                      to="/applications/$appId"
                      params={{ appId: String(row.id) }}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-accent hover:bg-accent-soft"
                    >
                      Open
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Summary chips ("3 applied · 1 interview")
// ---------------------------------------------------------------------------

function SummaryChips({ rows }: { rows: TrackerRow[] }) {
  const counts = new Map<ApplicationStatus, number>()
  for (const r of rows) counts.set(r.status, (counts.get(r.status) ?? 0) + 1)

  // Show in the natural status flow order, skipping any with a zero count.
  const parts = APPLICATION_STATUSES.filter((s) => counts.get(s)).map(
    (s) => ({ status: s, count: counts.get(s) as number }),
  )

  return (
    <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-zinc-500">
      <span className="font-medium text-zinc-700">
        {rows.length} {rows.length === 1 ? 'application' : 'applications'}
      </span>
      {parts.length > 0 ? <span className="text-zinc-300">·</span> : null}
      {parts.map((p, i) => (
        <span key={p.status} className="flex items-center gap-3">
          <span>
            <span className="font-semibold text-zinc-700">{p.count}</span>{' '}
            {statusLabel(p.status).toLowerCase()}
          </span>
          {i < parts.length - 1 ? <span className="text-zinc-300">·</span> : null}
        </span>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Inline status select (renders StatusPill colors, native select for UX)
// ---------------------------------------------------------------------------

/** Pastel pill styles mirrored from StatusPill so the trigger looks like a pill. */
const STATUS_STYLES: Record<ApplicationStatus, string> = {
  draft: 'bg-zinc-100 text-zinc-600',
  downloaded: 'bg-sky-50 text-sky-700',
  applied: 'bg-blue-50 text-blue-700',
  interview: 'bg-amber-50 text-amber-700',
  offer: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-700',
  no_response: 'bg-zinc-100 text-zinc-500',
}

function StatusSelect({
  value,
  onChange,
}: {
  value: ApplicationStatus
  onChange: (status: ApplicationStatus) => void
}) {
  return (
    <span
      className={cn(
        'relative inline-flex items-center gap-1 rounded-full pl-2.5 pr-1.5 py-0.5 text-xs font-medium',
        'cursor-pointer transition-shadow focus-within:ring-2 focus-within:ring-accent/40',
        STATUS_STYLES[value],
      )}
    >
      {statusLabel(value)}
      <ChevronDown className="h-3 w-3 opacity-60" aria-hidden />
      <select
        aria-label="Change status"
        value={value}
        onChange={(e) => onChange(e.target.value as ApplicationStatus)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {APPLICATION_STATUSES.map((s) => (
          <option key={s} value={s}>
            {statusLabel(s)}
          </option>
        ))}
      </select>
    </span>
  )
}

// ---------------------------------------------------------------------------
// Inline click-to-edit notes
// ---------------------------------------------------------------------------

function NotesCell({
  value,
  onSave,
}: {
  value: string | null
  onSave: (notes: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value ?? '')
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (editing) {
      const el = ref.current
      if (el) {
        el.focus()
        el.setSelectionRange(el.value.length, el.value.length)
      }
    }
  }, [editing])

  function commit() {
    setEditing(false)
    if (draft.trim() !== (value ?? '').trim()) onSave(draft)
  }

  if (editing) {
    return (
      <textarea
        ref={ref}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setDraft(value ?? '')
            setEditing(false)
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commit()
        }}
        rows={2}
        placeholder="Add a note…"
        className="w-full min-w-[200px] resize-y rounded-lg border border-border bg-white px-2.5 py-1.5 text-sm text-zinc-800 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
      />
    )
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(value ?? '')
        setEditing(true)
      }}
      className={cn(
        'block w-full max-w-[280px] rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-zinc-100',
        value ? 'text-zinc-700' : 'text-zinc-400 italic',
      )}
    >
      {value ?? 'Add a note…'}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Small table primitives + helpers
// ---------------------------------------------------------------------------

function Th({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <th
      className={cn(
        'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-zinc-400',
        className,
      )}
    >
      {children}
    </th>
  )
}

function Td({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return <td className={cn('px-4 py-3', className)}>{children}</td>
}

/** Format an SQLite timestamp ("YYYY-MM-DD HH:MM:SS", UTC) as a friendly date. */
function formatDate(value: string | null): string {
  if (!value) return '—'
  const iso = value.includes('T') ? value : value.replace(' ', 'T') + 'Z'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
