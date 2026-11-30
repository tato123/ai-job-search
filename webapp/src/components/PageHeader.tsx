import type { ReactNode } from 'react'
import { cn } from '~/lib/cn'

interface PageHeaderProps {
  title: string
  /** Short human subtitle — non-technical language per SPEC §7. */
  description?: string
  /** Right-aligned actions (buttons, etc.). */
  actions?: ReactNode
  className?: string
}

export function PageHeader({
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'mb-8 flex flex-wrap items-start justify-between gap-4',
        className,
      )}
    >
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-zinc-500">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  )
}
