import type { ReactNode } from 'react'
import { cn } from '~/lib/cn'

type Tone = 'neutral' | 'accent' | 'strong' | 'moderate' | 'weak'

const tones: Record<Tone, string> = {
  neutral: 'bg-zinc-100 text-zinc-600',
  accent: 'bg-accent-soft text-accent-text',
  strong: 'bg-score-strong-bg text-score-strong',
  moderate: 'bg-score-moderate-bg text-score-moderate',
  weak: 'bg-score-weak-bg text-score-weak',
}

interface BadgeProps {
  tone?: Tone
  icon?: ReactNode
  className?: string
  children: ReactNode
}

/** Small pill chip — used for strengths, gaps, tags, deadline flags. */
export function Badge({ tone = 'neutral', icon, className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}
