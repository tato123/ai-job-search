import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '~/lib/cn'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Adds a subtle shadow lift on hover (for interactive/clickable cards). */
  interactive?: boolean
  children?: ReactNode
}

export function Card({ interactive, className, children, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-card border border-border bg-surface',
        // Shadow only on hover/elevation moments per SPEC §7.
        interactive &&
          'cursor-pointer transition-shadow hover:shadow-md hover:shadow-zinc-200/60',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  )
}

/** Convenience padded body — 24px card padding per SPEC §7. */
export function CardBody({
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('p-card', className)} {...rest}>
      {children}
    </div>
  )
}
