import { useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import {
  ChevronDown,
  Sparkles,
  CalendarClock,
  AlertTriangle,
  Check,
  Trash2,
  Loader2,
} from 'lucide-react'
import { PageHeader, Card, CardBody, Button } from '~/components'
import { cn } from '~/lib/cn'
import {
  getSettings,
  saveSettings,
  clearJobsAndApplications,
  type AppSettings,
  type CronSchedule,
} from '~/server/settings/queries'

export const Route = createFileRoute('/settings')({
  component: SettingsPage,
  loader: () => getSettings(),
})

function SettingsPage() {
  const loaded = Route.useLoaderData()
  const router = useRouter()

  return (
    <>
      <PageHeader
        title="Settings"
        description="Choose how jobs are matched, how often to scan, and manage your saved data."
      />

      <div className="flex flex-col gap-6">
        <AiProviderSection settings={loaded} />
        <ScanScheduleSection settings={loaded} />
        <DangerZoneSection onCleared={() => router.invalidate()} />
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// Section shell
// ---------------------------------------------------------------------------

function Section({
  icon: Icon,
  title,
  description,
  children,
  tone = 'default',
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  children: React.ReactNode
  tone?: 'default' | 'danger'
}) {
  return (
    <Card className={cn(tone === 'danger' && 'border-red-200')}>
      <CardBody>
        <div className="flex items-start gap-3">
          <div
            className={cn(
              'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
              tone === 'danger'
                ? 'bg-red-50 text-red-600'
                : 'bg-accent-soft text-accent',
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
            <p className="mt-0.5 text-sm text-zinc-500">{description}</p>
            <div className="mt-5">{children}</div>
          </div>
        </div>
      </CardBody>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// AI provider
// ---------------------------------------------------------------------------

function AiProviderSection({ settings }: { settings: AppSettings }) {
  const [expanded, setExpanded] = useState(false)
  const [form, setForm] = useState({
    openaiBaseUrl: settings.openaiBaseUrl,
    openaiModel: settings.openaiModel,
    openaiApiKey: settings.openaiApiKey,
    anthropicApiKey: settings.anthropicApiKey,
    anthropicModel: settings.anthropicModel,
  })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  function update(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }))
    setSaved(false)
  }

  async function onSave() {
    setSaving(true)
    try {
      await saveSettings({ data: form })
      setSaved(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Section
      icon={Sparkles}
      title="How jobs are matched"
      description="JobPilot uses a matching engine to score jobs and write your CV and cover letter."
    >
      {/* Active mode card */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            <Check className="h-3.5 w-3.5" />
            Active
          </span>
          <span className="text-sm font-medium text-zinc-900">
            Built-in test mode
          </span>
        </div>
        <p className="mt-2 text-sm text-zinc-600">
          Everything runs on your computer using ready-made examples — no account,
          no internet connection, and nothing to pay for. This is the recommended
          way to explore JobPilot end to end.
        </p>
      </div>

      {/* Collapsible: connect your own model */}
      <div className="mt-4 overflow-hidden rounded-xl border border-border">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          aria-expanded={expanded}
        >
          <span>Connect your own model (advanced)</span>
          <ChevronDown
            className={cn(
              'h-4 w-4 text-zinc-400 transition-transform',
              expanded && 'rotate-180',
            )}
          />
        </button>

        {expanded ? (
          <div className="border-t border-border px-4 py-4">
            <p className="mb-4 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-500">
              These details are saved securely on this machine but stay inactive
              while you're in test mode. They're here for when a hosted model is
              wired up.
            </p>

            <FieldGroup label="OpenAI-compatible (e.g. a local server)">
              <Field
                label="Base URL"
                placeholder="http://localhost:11434/v1"
                value={form.openaiBaseUrl}
                onChange={(v) => update('openaiBaseUrl', v)}
              />
              <Field
                label="Model"
                placeholder="llama-3.1-8b-instruct"
                value={form.openaiModel}
                onChange={(v) => update('openaiModel', v)}
              />
              <Field
                label="API key"
                type="password"
                placeholder="Optional for local servers"
                value={form.openaiApiKey}
                onChange={(v) => update('openaiApiKey', v)}
              />
            </FieldGroup>

            <FieldGroup label="Anthropic" className="mt-5">
              <Field
                label="API key"
                type="password"
                placeholder="sk-ant-…"
                value={form.anthropicApiKey}
                onChange={(v) => update('anthropicApiKey', v)}
              />
              <Field
                label="Model"
                placeholder="claude-sonnet-4-5"
                value={form.anthropicModel}
                onChange={(v) => update('anthropicModel', v)}
              />
            </FieldGroup>

            <div className="mt-5 flex items-center gap-3">
              <Button onClick={onSave} disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  'Save connection details'
                )}
              </Button>
              {saved ? (
                <span className="inline-flex items-center gap-1 text-sm text-emerald-600">
                  <Check className="h-4 w-4" />
                  Saved (not used in test mode)
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Section>
  )
}

function FieldGroup({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={className}>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
        {label}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: 'text' | 'password'
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-zinc-600">{label}</span>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-zinc-800 placeholder:text-zinc-400 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
      />
    </label>
  )
}

// ---------------------------------------------------------------------------
// Scan schedule
// ---------------------------------------------------------------------------

const SCHEDULE_OPTIONS: { value: CronSchedule; label: string; hint: string }[] = [
  { value: 'off', label: 'Off', hint: 'Only scan when you press “Scan now”.' },
  { value: 'hourly', label: 'Every hour', hint: 'Check for new jobs each hour.' },
  { value: 'daily', label: 'Once a day', hint: 'Check for new jobs each day.' },
]

function ScanScheduleSection({ settings }: { settings: AppSettings }) {
  const [schedule, setSchedule] = useState<CronSchedule>(settings.cronSchedule)
  const [saving, setSaving] = useState(false)

  async function onChange(value: CronSchedule) {
    setSchedule(value)
    setSaving(true)
    try {
      await saveSettings({ data: { cronSchedule: value } })
    } finally {
      setSaving(false)
    }
  }

  const active = SCHEDULE_OPTIONS.find((o) => o.value === schedule)

  return (
    <Section
      icon={CalendarClock}
      title="Automatic scanning"
      description="Let JobPilot look for new matching jobs on a schedule."
    >
      <div className="max-w-sm">
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-zinc-700">
            Scan for new jobs
          </span>
          <div className="relative">
            <select
              value={schedule}
              onChange={(e) => onChange(e.target.value as CronSchedule)}
              className="w-full appearance-none rounded-lg border border-border bg-white px-3 py-2 pr-9 text-sm text-zinc-800 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            >
              {SCHEDULE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          </div>
        </label>
        <p className="mt-2 flex items-center gap-2 text-xs text-zinc-500">
          {saving ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Saving…
            </>
          ) : (
            active?.hint
          )}
        </p>
      </div>
    </Section>
  )
}

// ---------------------------------------------------------------------------
// Danger zone
// ---------------------------------------------------------------------------

function DangerZoneSection({ onCleared }: { onCleared: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [done, setDone] = useState(false)

  async function onClear() {
    setClearing(true)
    try {
      await clearJobsAndApplications()
      setDone(true)
      setConfirming(false)
      onCleared()
    } finally {
      setClearing(false)
    }
  }

  return (
    <Section
      icon={AlertTriangle}
      title="Clear jobs & applications"
      description="Remove all matched jobs and generated applications. Your profile and settings are kept."
      tone="danger"
    >
      {!confirming ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="danger"
            leftIcon={<Trash2 className="h-4 w-4" />}
            onClick={() => {
              setDone(false)
              setConfirming(true)
            }}
          >
            Clear jobs & applications
          </Button>
          {done ? (
            <span className="inline-flex items-center gap-1 text-sm text-emerald-600">
              <Check className="h-4 w-4" />
              Cleared. Your profile is still here.
            </span>
          ) : null}
        </div>
      ) : (
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
          <p className="text-sm font-medium text-zinc-900">
            Delete all jobs and applications?
          </p>
          <p className="mt-1 text-sm text-zinc-600">
            This removes every matched job, generated CV, cover letter and its
            tracking history. This can't be undone. Your resume, profile and
            settings stay exactly as they are.
          </p>
          <div className="mt-4 flex items-center gap-2">
            <Button variant="danger" onClick={onClear} disabled={clearing}>
              {clearing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Yes, clear everything'
              )}
            </Button>
            <Button
              variant="ghost"
              onClick={() => setConfirming(false)}
              disabled={clearing}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Section>
  )
}
