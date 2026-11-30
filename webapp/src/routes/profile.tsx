import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  AlertCircle,
  Ban,
  Briefcase,
  CheckCircle2,
  FileText,
  GraduationCap,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Target,
  Trash2,
  UploadCloud,
  UserRound,
  Wrench,
  X,
} from 'lucide-react'
import { Button, Card, CardBody, PageHeader } from '~/components'
import { cn } from '~/lib/cn'
import type {
  ProfileCertification,
  ProfileEducation,
  ProfileExperience,
} from '~/server/db/schema'
import type { StructuredProfile } from '~/server/ai/tasks'
import {
  computeCompleteness,
  type Completeness,
} from '~/server/profile/completeness'
import {
  getProfile,
  saveProfile,
  uploadResume,
  type LastUpload,
} from '~/server/profile/functions'

export const Route = createFileRoute('/profile')({
  component: ProfilePage,
  loader: async () => await getProfile(),
})

// ---------------------------------------------------------------------------
// Shared input styling
// ---------------------------------------------------------------------------

const inputClass =
  'w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-zinc-900 ' +
  'placeholder:text-zinc-400 transition-colors focus:border-accent focus:outline-none ' +
  'focus:ring-2 focus:ring-accent/20 disabled:bg-zinc-50 disabled:text-zinc-400'

const labelClass = 'mb-1.5 block text-xs font-medium text-zinc-500'

function Field({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <label className={cn('block', className)}>
      <span className={labelClass}>{label}</span>
      {children}
    </label>
  )
}

/**
 * A textarea that grows to fit its content instead of clipping or forcing an
 * inner scrollbar. It measures `scrollHeight` on mount and whenever `value`
 * changes (including programmatic changes from a resume extraction), so
 * extracted text is always fully visible without manual dragging.
 */
function AutoGrowTextarea({
  value,
  onChange,
  className,
  minRows = 2,
  placeholder,
}: {
  value: string
  onChange: (value: string) => void
  className?: string
  minRows?: number
  placeholder?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  const resize = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    // With `box-sizing: border-box`, height includes the border but
    // `scrollHeight` does not — add the vertical border back so the content
    // isn't clipped by the border width.
    const borderY = el.offsetHeight - el.clientHeight
    el.style.height = `${el.scrollHeight + borderY}px`
  }, [])

  useLayoutEffect(() => {
    resize()
  }, [value, resize])

  return (
    <textarea
      ref={ref}
      className={cn('resize-none overflow-hidden', className)}
      rows={minRows}
      value={value}
      placeholder={placeholder}
      onChange={(e) => {
        onChange(e.target.value)
        resize()
      }}
    />
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function profileHasContent(p: StructuredProfile): boolean {
  return (
    p.fullName.trim().length > 0 ||
    p.email.trim().length > 0 ||
    p.experiences.length > 0 ||
    p.skills.primary.length > 0
  )
}

function ProfilePage() {
  const initial = Route.useLoaderData()

  const [profile, setProfile] = useState<StructuredProfile>(initial.profile)
  const [lastUpload, setLastUpload] = useState<LastUpload | null>(
    initial.lastUpload,
  )
  const [dirty, setDirty] = useState(false)

  // Upload state
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [pending, setPending] = useState<{
    profile: StructuredProfile
    filename: string
  } | null>(null)

  // Save state
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState(false)

  const completeness = useMemo(() => computeCompleteness(profile), [profile])

  // Full-object replace (structural edits: lists, chips).
  const mutate = useCallback((next: StructuredProfile) => {
    setProfile(next)
    setDirty(true)
    setJustSaved(false)
  }, [])

  // Shallow field patch (identity, summary).
  const patch = useCallback((fields: Partial<StructuredProfile>) => {
    setProfile((prev) => ({ ...prev, ...fields }))
    setDirty(true)
    setJustSaved(false)
  }, [])

  const applyExtraction = useCallback((p: StructuredProfile) => {
    setProfile(p)
    setDirty(true)
    setJustSaved(false)
    setPending(null)
  }, [])

  const handleFile = useCallback(
    async (file: File) => {
      setUploadError(null)
      setUploading(true)
      try {
        const fd = new FormData()
        fd.append('file', file)
        const result = await uploadResume({ data: fd })
        setLastUpload({
          filename: result.filename,
          uploadedAt: new Date().toISOString(),
        })
        // Confirm before replacing meaningful form content (SPEC §4.2).
        if (profileHasContent(profile)) {
          setPending({ profile: result.profile, filename: result.filename })
        } else {
          applyExtraction(result.profile)
        }
      } catch (err) {
        setUploadError(
          err instanceof Error
            ? err.message
            : 'Something went wrong reading that file. Please try again.',
        )
      } finally {
        setUploading(false)
      }
    },
    [profile, applyExtraction],
  )

  const handleSave = useCallback(async () => {
    setSaving(true)
    setSaveError(null)
    try {
      const result = await saveProfile({ data: profile })
      setProfile(result.profile)
      setLastUpload(result.lastUpload)
      setDirty(false)
      setJustSaved(true)
      window.setTimeout(() => setJustSaved(false), 2500)
    } catch {
      setSaveError(
        'We could not save your profile. Please check your details and try again.',
      )
    } finally {
      setSaving(false)
    }
  }, [profile])

  return (
    <>
      <PageHeader
        title="Your profile"
        description="This is what we use to match you with jobs and tailor your CV. Upload a resume to fill it in automatically, then review and edit anything."
        actions={
          <SaveButton
            dirty={dirty}
            saving={saving}
            justSaved={justSaved}
            onSave={handleSave}
          />
        }
      />

      <div className="mx-auto grid max-w-content gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          <UploadZone
            uploading={uploading}
            error={uploadError}
            lastUpload={lastUpload}
            onFile={handleFile}
          />

          <IdentitySection profile={profile} patch={patch} />
          <SummarySection profile={profile} patch={patch} />
          <ExperienceSection profile={profile} mutate={mutate} />
          <SkillsSection profile={profile} mutate={mutate} />
          <EducationSection profile={profile} mutate={mutate} />
          <CertificationSection profile={profile} mutate={mutate} />
          <PreferencesSection profile={profile} mutate={mutate} />

          {saveError ? (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {saveError}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3 pb-2">
            {dirty ? (
              <span className="text-xs text-zinc-400">You have unsaved changes</span>
            ) : null}
            <SaveButton
              dirty={dirty}
              saving={saving}
              justSaved={justSaved}
              onSave={handleSave}
            />
          </div>
        </div>

        <div className="lg:sticky lg:top-8 lg:self-start">
          <CompletenessMeter completeness={completeness} />
        </div>
      </div>

      {pending ? (
        <ConfirmDialog
          filename={pending.filename}
          onCancel={() => setPending(null)}
          onConfirm={() => applyExtraction(pending.profile)}
        />
      ) : null}
    </>
  )
}

// ---------------------------------------------------------------------------
// Save button
// ---------------------------------------------------------------------------

function SaveButton({
  dirty,
  saving,
  justSaved,
  onSave,
}: {
  dirty: boolean
  saving: boolean
  justSaved: boolean
  onSave: () => void
}) {
  if (justSaved) {
    return (
      <Button
        variant="secondary"
        disabled
        leftIcon={<CheckCircle2 className="h-4 w-4 text-score-strong" />}
      >
        Saved
      </Button>
    )
  }
  return (
    <Button
      onClick={onSave}
      disabled={saving || !dirty}
      leftIcon={saving ? <Loader2 className="h-4 w-4 animate-spin" /> : undefined}
    >
      {saving ? 'Saving…' : 'Save profile'}
    </Button>
  )
}

// ---------------------------------------------------------------------------
// Upload zone
// ---------------------------------------------------------------------------

function UploadZone({
  uploading,
  error,
  lastUpload,
  onFile,
}: {
  uploading: boolean
  error: string | null
  lastUpload: LastUpload | null
  onFile: (file: File) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const pick = () => inputRef.current?.click()

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (uploading) return
    const file = e.dataTransfer.files?.[0]
    if (file) onFile(file)
  }

  return (
    <Card>
      <CardBody>
        <div
          role="button"
          tabIndex={0}
          onClick={pick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              pick()
            }
          }}
          onDragOver={(e) => {
            e.preventDefault()
            if (!uploading) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          aria-disabled={uploading}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors',
            dragging
              ? 'border-accent bg-accent-soft'
              : 'border-border bg-canvas hover:border-accent/50 hover:bg-accent-soft/40',
            uploading && 'pointer-events-none opacity-70',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.txt,.md"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) onFile(file)
              e.target.value = ''
            }}
          />
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-accent-soft text-accent">
            {uploading ? (
              <Loader2 className="h-6 w-6 animate-spin" strokeWidth={1.75} />
            ) : (
              <UploadCloud className="h-6 w-6" strokeWidth={1.75} />
            )}
          </div>
          {uploading ? (
            <>
              <p className="text-sm font-semibold text-zinc-900">
                Reading your resume…
              </p>
              <p className="mt-1 text-sm text-zinc-500">
                This only takes a moment.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-zinc-900">
                {lastUpload ? 'Upload a new resume' : 'Upload your resume'}
              </p>
              <p className="mt-1 max-w-sm text-sm text-zinc-500">
                Drag and drop a file here, or{' '}
                <span className="font-medium text-accent">browse</span> to choose
                one. PDF, TXT, or Markdown.
              </p>
            </>
          )}
        </div>

        {error ? (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        ) : lastUpload ? (
          <div className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
            <FileText className="h-4 w-4 text-zinc-400" />
            <span>
              Last uploaded{' '}
              <span className="font-medium text-zinc-700">
                {lastUpload.filename}
              </span>
            </span>
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Section shell
// ---------------------------------------------------------------------------

function SectionCard({
  icon: Icon,
  title,
  description,
  action,
  children,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>
  title: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card>
      <CardBody className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Icon className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">{title}</h2>
              {description ? (
                <p className="mt-0.5 text-xs text-zinc-500">{description}</p>
              ) : null}
            </div>
          </div>
          {action}
        </div>
        {children}
      </CardBody>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Identity + summary
// ---------------------------------------------------------------------------

function IdentitySection({
  profile,
  patch,
}: {
  profile: StructuredProfile
  patch: (f: Partial<StructuredProfile>) => void
}) {
  return (
    <SectionCard
      icon={UserRound}
      title="About you"
      description="Your name, contact details, and headline."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name">
          <input
            className={inputClass}
            value={profile.fullName}
            placeholder="Jane Smith"
            onChange={(e) => patch({ fullName: e.target.value })}
          />
        </Field>
        <Field label="Email">
          <input
            className={inputClass}
            type="email"
            value={profile.email}
            placeholder="jane@example.com"
            onChange={(e) => patch({ email: e.target.value })}
          />
        </Field>
        <Field label="Phone">
          <input
            className={inputClass}
            value={profile.phone}
            placeholder="+1 555 000 0000"
            onChange={(e) => patch({ phone: e.target.value })}
          />
        </Field>
        <Field label="Location">
          <input
            className={inputClass}
            value={profile.location}
            placeholder="City, Country"
            onChange={(e) => patch({ location: e.target.value })}
          />
        </Field>
        <Field label="Headline" className="sm:col-span-2">
          <input
            className={inputClass}
            value={profile.headline}
            placeholder="Senior Full-Stack Engineer"
            onChange={(e) => patch({ headline: e.target.value })}
          />
        </Field>
      </div>
    </SectionCard>
  )
}

function SummarySection({
  profile,
  patch,
}: {
  profile: StructuredProfile
  patch: (f: Partial<StructuredProfile>) => void
}) {
  return (
    <SectionCard
      icon={FileText}
      title="Summary"
      description="A few sentences describing your experience and what you're looking for."
    >
      <AutoGrowTextarea
        className={cn(inputClass, 'min-h-28 leading-relaxed')}
        minRows={3}
        value={profile.summary}
        placeholder="Experienced engineer with a track record of…"
        onChange={(summary) => patch({ summary })}
      />
    </SectionCard>
  )
}

// ---------------------------------------------------------------------------
// Experience
// ---------------------------------------------------------------------------

function ExperienceSection({
  profile,
  mutate,
}: {
  profile: StructuredProfile
  mutate: (p: StructuredProfile) => void
}) {
  const experiences = profile.experiences

  const update = (idx: number, next: ProfileExperience) =>
    mutate({
      ...profile,
      experiences: experiences.map((e, i) => (i === idx ? next : e)),
    })
  const remove = (idx: number) =>
    mutate({
      ...profile,
      experiences: experiences.filter((_, i) => i !== idx),
    })
  const add = () =>
    mutate({
      ...profile,
      experiences: [...experiences, { title: '', company: '', bullets: [] }],
    })

  return (
    <SectionCard
      icon={Briefcase}
      title="Work experience"
      description="Your roles and the highlights that show your impact."
      action={
        <Button
          size="sm"
          variant="secondary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={add}
        >
          Add role
        </Button>
      }
    >
      {experiences.length === 0 ? (
        <EmptyRow text="No roles yet. Add one, or upload a resume to fill these in." />
      ) : (
        <div className="flex flex-col gap-4">
          {experiences.map((exp, idx) => (
            <ExperienceEditor
              key={idx}
              exp={exp}
              onChange={(next) => update(idx, next)}
              onRemove={() => remove(idx)}
            />
          ))}
        </div>
      )}
    </SectionCard>
  )
}

function ExperienceEditor({
  exp,
  onChange,
  onRemove,
}: {
  exp: ProfileExperience
  onChange: (next: ProfileExperience) => void
  onRemove: () => void
}) {
  const set = (fields: Partial<ProfileExperience>) =>
    onChange({ ...exp, ...fields })

  const setBullet = (i: number, value: string) =>
    onChange({
      ...exp,
      bullets: exp.bullets.map((b, j) => (j === i ? value : b)),
    })
  const removeBullet = (i: number) =>
    onChange({ ...exp, bullets: exp.bullets.filter((_, j) => j !== i) })
  const addBullet = () => onChange({ ...exp, bullets: [...exp.bullets, ''] })

  return (
    <div className="rounded-xl border border-border bg-canvas/60 p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          <Field label="Job title">
            <input
              className={inputClass}
              value={exp.title}
              placeholder="Senior Software Engineer"
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field label="Company">
            <input
              className={inputClass}
              value={exp.company}
              placeholder="Acme Inc."
              onChange={(e) => set({ company: e.target.value })}
            />
          </Field>
          <Field label="Location">
            <input
              className={inputClass}
              value={exp.location ?? ''}
              placeholder="City, Country"
              onChange={(e) => set({ location: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start">
              <input
                className={inputClass}
                value={exp.startDate ?? ''}
                placeholder="Jan 2021"
                onChange={(e) => set({ startDate: e.target.value })}
              />
            </Field>
            <Field label="End">
              <input
                className={inputClass}
                value={exp.current ? 'Present' : exp.endDate ?? ''}
                placeholder="Present"
                disabled={exp.current}
                onChange={(e) => set({ endDate: e.target.value })}
              />
            </Field>
          </div>
        </div>
        <IconButton label="Remove role" onClick={onRemove}>
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>

      <label className="mb-3 flex items-center gap-2 text-xs font-medium text-zinc-500">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-border text-accent focus:ring-accent/30"
          checked={!!exp.current}
          onChange={(e) =>
            set({
              current: e.target.checked,
              endDate: e.target.checked ? undefined : exp.endDate,
            })
          }
        />
        I currently work here
      </label>

      <span className={labelClass}>Highlights</span>
      <div className="flex flex-col gap-2">
        {exp.bullets.map((bullet, i) => (
          <div key={i} className="flex items-start gap-2">
            <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-accent/50" />
            <AutoGrowTextarea
              className={cn(inputClass, 'min-h-10 py-2 leading-snug')}
              value={bullet}
              placeholder="Describe an achievement or responsibility…"
              onChange={(value) => setBullet(i, value)}
            />
            <IconButton label="Remove highlight" onClick={() => removeBullet(i)}>
              <X className="h-4 w-4" />
            </IconButton>
          </div>
        ))}
        <button
          type="button"
          onClick={addBullet}
          className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-hover"
        >
          <Plus className="h-3.5 w-3.5" /> Add highlight
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

function SkillsSection({
  profile,
  mutate,
}: {
  profile: StructuredProfile
  mutate: (p: StructuredProfile) => void
}) {
  const setPrimary = (primary: string[]) =>
    mutate({ ...profile, skills: { ...profile.skills, primary } })
  const setSecondary = (secondary: string[]) =>
    mutate({ ...profile, skills: { ...profile.skills, secondary } })

  return (
    <SectionCard
      icon={Wrench}
      title="Skills"
      description="Add the skills you want to be matched on. Core skills carry the most weight."
    >
      <div className="flex flex-col gap-5">
        <ChipEditor
          label="Core skills"
          values={profile.skills.primary}
          onChange={setPrimary}
          placeholder="e.g. TypeScript"
          tone="accent"
        />
        <ChipEditor
          label="Additional skills"
          values={profile.skills.secondary}
          onChange={setSecondary}
          placeholder="e.g. Docker"
          tone="neutral"
        />
      </div>
    </SectionCard>
  )
}

// ---------------------------------------------------------------------------
// Education
// ---------------------------------------------------------------------------

function EducationSection({
  profile,
  mutate,
}: {
  profile: StructuredProfile
  mutate: (p: StructuredProfile) => void
}) {
  const education = profile.education
  const update = (idx: number, next: ProfileEducation) =>
    mutate({
      ...profile,
      education: education.map((e, i) => (i === idx ? next : e)),
    })
  const remove = (idx: number) =>
    mutate({ ...profile, education: education.filter((_, i) => i !== idx) })
  const add = () =>
    mutate({
      ...profile,
      education: [...education, { degree: '', institution: '' }],
    })

  return (
    <SectionCard
      icon={GraduationCap}
      title="Education"
      description="Your degrees and qualifications."
      action={
        <Button
          size="sm"
          variant="secondary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={add}
        >
          Add education
        </Button>
      }
    >
      {education.length === 0 ? (
        <EmptyRow text="No education added yet." />
      ) : (
        <div className="flex flex-col gap-4">
          {education.map((edu, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-border bg-canvas/60 p-4"
            >
              <div className="flex items-start gap-2">
                <div className="grid flex-1 gap-3 sm:grid-cols-2">
                  <Field label="Degree">
                    <input
                      className={inputClass}
                      value={edu.degree}
                      placeholder="BS Computer Science"
                      onChange={(e) =>
                        update(idx, { ...edu, degree: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Field of study">
                    <input
                      className={inputClass}
                      value={edu.field ?? ''}
                      placeholder="Computer Science"
                      onChange={(e) =>
                        update(idx, { ...edu, field: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Institution">
                    <input
                      className={inputClass}
                      value={edu.institution}
                      placeholder="University of…"
                      onChange={(e) =>
                        update(idx, { ...edu, institution: e.target.value })
                      }
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Start year">
                      <input
                        className={inputClass}
                        value={edu.startYear ?? ''}
                        placeholder="2011"
                        onChange={(e) =>
                          update(idx, { ...edu, startYear: e.target.value })
                        }
                      />
                    </Field>
                    <Field label="End year">
                      <input
                        className={inputClass}
                        value={edu.endYear ?? ''}
                        placeholder="2015"
                        onChange={(e) =>
                          update(idx, { ...edu, endYear: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <Field label="Details" className="sm:col-span-2">
                    <AutoGrowTextarea
                      className={cn(inputClass, 'min-h-10 py-2 leading-snug')}
                      value={edu.details ?? ''}
                      placeholder="Honours, thesis, relevant coursework…"
                      onChange={(details) => update(idx, { ...edu, details })}
                    />
                  </Field>
                </div>
                <IconButton label="Remove education" onClick={() => remove(idx)}>
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  )
}

// ---------------------------------------------------------------------------
// Certifications
// ---------------------------------------------------------------------------

function CertificationSection({
  profile,
  mutate,
}: {
  profile: StructuredProfile
  mutate: (p: StructuredProfile) => void
}) {
  const certs = profile.certifications
  const update = (idx: number, next: ProfileCertification) =>
    mutate({
      ...profile,
      certifications: certs.map((c, i) => (i === idx ? next : c)),
    })
  const remove = (idx: number) =>
    mutate({ ...profile, certifications: certs.filter((_, i) => i !== idx) })
  const add = () =>
    mutate({ ...profile, certifications: [...certs, { name: '' }] })

  return (
    <SectionCard
      icon={CheckCircle2}
      title="Certifications"
      description="Any certifications or courses worth highlighting."
      action={
        <Button
          size="sm"
          variant="secondary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={add}
        >
          Add certification
        </Button>
      }
    >
      {certs.length === 0 ? (
        <EmptyRow text="No certifications added yet." />
      ) : (
        <div className="flex flex-col gap-3">
          {certs.map((cert, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2 rounded-xl border border-border bg-canvas/60 p-4"
            >
              <div className="grid flex-1 gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
                <Field label="Name">
                  <input
                    className={inputClass}
                    value={cert.name}
                    placeholder="AWS Certified Solutions Architect"
                    onChange={(e) =>
                      update(idx, { ...cert, name: e.target.value })
                    }
                  />
                </Field>
                <Field label="Completed">
                  <input
                    className={inputClass}
                    value={cert.completed ?? ''}
                    placeholder="2023"
                    onChange={(e) =>
                      update(idx, { ...cert, completed: e.target.value })
                    }
                  />
                </Field>
              </div>
              <IconButton
                label="Remove certification"
                onClick={() => remove(idx)}
              >
                <Trash2 className="h-4 w-4" />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  )
}

// ---------------------------------------------------------------------------
// Preferences / constraints
// ---------------------------------------------------------------------------

function PreferencesSection({
  profile,
  mutate,
}: {
  profile: StructuredProfile
  mutate: (p: StructuredProfile) => void
}) {
  const c = profile.constraints
  const setConstraints = (fields: Partial<typeof c>) =>
    mutate({ ...profile, constraints: { ...c, ...fields } })

  return (
    <SectionCard
      icon={Target}
      title="Work preferences"
      description="Where you'll work, the roles you're targeting, and your hard limits."
    >
      <div className="flex flex-col gap-5">
        <ChipEditor
          label="Preferred locations"
          hint="Cities or “Remote” — anywhere you'd be happy to work."
          icon={<MapPin className="h-3.5 w-3.5" />}
          values={c.locations}
          onChange={(locations) => setConstraints({ locations })}
          placeholder="e.g. Remote (US)"
          tone="accent"
        />
        <ChipEditor
          label="Target roles & sectors"
          hint="The kinds of roles or industries you want."
          icon={<Target className="h-3.5 w-3.5" />}
          values={c.targets}
          onChange={(targets) => setConstraints({ targets })}
          placeholder="e.g. Fintech"
          tone="neutral"
        />
        <ChipEditor
          label="Deal-breakers"
          hint="Things that would rule a job out for you."
          icon={<Ban className="h-3.5 w-3.5" />}
          values={c.dealBreakers}
          onChange={(dealBreakers) => setConstraints({ dealBreakers })}
          placeholder="e.g. No relocation"
          tone="weak"
        />
      </div>
    </SectionCard>
  )
}

// ---------------------------------------------------------------------------
// Chip editor
// ---------------------------------------------------------------------------

const chipTones = {
  accent: 'bg-accent-soft text-accent-text',
  neutral: 'bg-zinc-100 text-zinc-600',
  weak: 'bg-score-weak-bg text-score-weak',
} as const

function ChipEditor({
  label,
  hint,
  icon,
  values,
  onChange,
  placeholder,
  tone = 'neutral',
}: {
  label: string
  hint?: string
  icon?: React.ReactNode
  values: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  tone?: keyof typeof chipTones
}) {
  const [draft, setDraft] = useState('')

  const commit = () => {
    const value = draft.trim()
    if (!value) return
    if (values.some((v) => v.toLowerCase() === value.toLowerCase())) {
      setDraft('')
      return
    }
    onChange([...values, value])
    setDraft('')
  }

  const remove = (i: number) => onChange(values.filter((_, j) => j !== i))

  return (
    <div>
      <div className="mb-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-600">
          {icon}
          {label}
        </span>
        {hint ? <p className="mt-0.5 text-xs text-zinc-400">{hint}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {values.map((value, i) => (
          <span
            key={i}
            className={cn(
              'inline-flex items-center gap-1 rounded-full py-1 pl-3 pr-1.5 text-xs font-medium',
              chipTones[tone],
            )}
          >
            {value}
            <button
              type="button"
              onClick={() => remove(i)}
              aria-label={`Remove ${value}`}
              className="flex h-4 w-4 items-center justify-center rounded-full hover:bg-black/10"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          className={cn(inputClass, 'h-8 w-40 flex-1 py-1')}
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Backspace' && !draft && values.length) {
              remove(values.length - 1)
            }
          }}
          onBlur={commit}
        />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Completeness meter
// ---------------------------------------------------------------------------

function CompletenessMeter({ completeness }: { completeness: Completeness }) {
  const { percent, sections, hints } = completeness
  const tone =
    percent >= 75
      ? 'text-score-strong'
      : percent >= 50
        ? 'text-score-moderate'
        : 'text-score-weak'
  const barTone =
    percent >= 75
      ? 'bg-score-strong'
      : percent >= 50
        ? 'bg-score-moderate'
        : 'bg-score-weak'

  return (
    <Card>
      <CardBody className="flex flex-col gap-4">
        <div>
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">
              Profile strength
            </h2>
            <span className={cn('text-lg font-semibold tabular-nums', tone)}>
              {percent}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-100">
            <div
              className={cn('h-full rounded-full transition-all', barTone)}
              style={{ width: `${Math.max(percent, 4)}%` }}
            />
          </div>
        </div>

        <ul className="flex flex-col gap-2">
          {sections.map((s) => (
            <li key={s.id} className="flex items-center gap-2 text-sm">
              {s.filled ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-score-strong" />
              ) : (
                <span className="h-4 w-4 shrink-0 rounded-full border-2 border-zinc-200" />
              )}
              <span className={s.filled ? 'text-zinc-500' : 'text-zinc-700'}>
                {s.label}
              </span>
            </li>
          ))}
        </ul>

        {hints.length > 0 ? (
          <div className="rounded-lg bg-accent-soft/60 p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-accent-text">
              <Sparkles className="h-3.5 w-3.5" />
              Next, add this
            </div>
            <p className="text-xs leading-relaxed text-zinc-600">{hints[0]}</p>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg bg-score-strong-bg p-3 text-xs font-medium text-score-strong">
            <CheckCircle2 className="h-4 w-4" />
            Your profile looks great and ready to match.
          </div>
        )}
      </CardBody>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Confirm dialog
// ---------------------------------------------------------------------------

function ConfirmDialog({
  filename,
  onCancel,
  onConfirm,
}: {
  filename: string
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-card border border-border bg-surface p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-score-moderate-bg text-score-moderate">
          <AlertCircle className="h-5 w-5" />
        </div>
        <h3 className="text-base font-semibold text-zinc-900">
          Replace your edited profile with the new extraction?
        </h3>
        <p className="mt-1.5 text-sm text-zinc-500">
          We read <span className="font-medium text-zinc-700">{filename}</span>{' '}
          and pulled out a fresh profile. Applying it will overwrite the details
          currently in the form. Your last saved profile isn't changed until you
          press Save.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Keep my edits
          </Button>
          <Button onClick={onConfirm}>Use the new extraction</Button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Small shared bits
// ---------------------------------------------------------------------------

function EmptyRow({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-canvas/50 px-4 py-6 text-center text-sm text-zinc-400">
      {text}
    </div>
  )
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600"
    >
      {children}
    </button>
  )
}
