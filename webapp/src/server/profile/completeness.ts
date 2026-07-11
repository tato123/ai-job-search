import type { StructuredProfile } from '~/server/ai/tasks'

/*
 * Profile completeness meter (SPEC §4.2).
 *
 * Pure, dependency-free scoring so it can run in the browser as the user edits
 * the form (live meter) and on the server if ever needed. Each section is worth
 * an equal share; the meter reports a percentage plus friendly hints on what to
 * add next, in priority order.
 */

export interface CompletenessSection {
  id: string
  label: string
  filled: boolean
  /** Friendly nudge shown when the section is empty. */
  hint: string
}

export interface Completeness {
  /** 0-100 percentage of sections filled. */
  percent: number
  sections: CompletenessSection[]
  /** Hints for the still-empty sections, in priority order. */
  hints: string[]
}

function hasText(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

/** Compute completeness for a (possibly partial) structured profile. */
export function computeCompleteness(profile: StructuredProfile): Completeness {
  const sections: CompletenessSection[] = [
    {
      id: 'identity',
      label: 'Your name and contact details',
      filled: hasText(profile.fullName) && hasText(profile.email),
      hint: 'Add your name and email so employers can reach you.',
    },
    {
      id: 'headline',
      label: 'A professional headline',
      filled: hasText(profile.headline),
      hint: 'Add a short headline, like “Senior Full-Stack Engineer”.',
    },
    {
      id: 'summary',
      label: 'A short summary',
      filled: hasText(profile.summary),
      hint: 'Write a few sentences summarising your experience.',
    },
    {
      id: 'experience',
      label: 'Your work experience',
      filled: (profile.experiences?.length ?? 0) > 0,
      hint: 'Add at least one role, with a couple of highlights.',
    },
    {
      id: 'skills',
      label: 'Your key skills',
      filled: (profile.skills?.primary?.length ?? 0) > 0,
      hint: 'Add your core skills so we can match you to the right jobs.',
    },
    {
      id: 'education',
      label: 'Your education',
      filled: (profile.education?.length ?? 0) > 0,
      hint: 'Add your degree or most relevant qualification.',
    },
    {
      id: 'preferences',
      label: 'Your work preferences',
      filled:
        (profile.constraints?.locations?.length ?? 0) > 0 ||
        (profile.constraints?.targets?.length ?? 0) > 0,
      hint: 'Tell us where you want to work and the roles you are targeting.',
    },
  ]

  const filledCount = sections.filter((s) => s.filled).length
  const percent = Math.round((filledCount / sections.length) * 100)
  const hints = sections.filter((s) => !s.filled).map((s) => s.hint)

  return { percent, sections, hints }
}
