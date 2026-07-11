import { cn } from '~/lib/cn'

interface ScoreBadgeProps {
  /** Overall match score, 0-100. */
  score: number
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * Color-coded match score per SPEC §7:
 *   emerald >= 75, amber 50-74, red < 50.
 * User-facing language avoids jargon ("match score", not "rank").
 */
export function scoreTone(score: number): 'strong' | 'moderate' | 'weak' {
  if (score >= 75) return 'strong'
  if (score >= 50) return 'moderate'
  return 'weak'
}

const toneClasses = {
  strong: 'bg-score-strong-bg text-score-strong',
  moderate: 'bg-score-moderate-bg text-score-moderate',
  weak: 'bg-score-weak-bg text-score-weak',
} as const

const sizeClasses = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-lg',
} as const

export function ScoreBadge({ score, size = 'md', className }: ScoreBadgeProps) {
  const tone = scoreTone(score)
  return (
    <div
      className={cn(
        'inline-flex flex-col items-center justify-center rounded-full font-semibold tabular-nums',
        toneClasses[tone],
        sizeClasses[size],
        className,
      )}
      title={`Match score: ${score} / 100`}
      aria-label={`Match score ${score} out of 100`}
    >
      {score}
    </div>
  )
}
