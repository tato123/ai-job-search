import { createFileRoute } from '@tanstack/react-router'
import { SlidersHorizontal } from 'lucide-react'
import { PageHeader, EmptyState } from '~/components'

// Settings (AI provider mode, scan schedule, data reset) land in Phase 2D.
export const Route = createFileRoute('/settings')({
  component: SettingsPage,
})

function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description="Choose how jobs are matched, how often to scan, and manage your data."
      />
      <EmptyState
        icon={SlidersHorizontal}
        title="Settings coming soon"
        description="You'll be able to set your scan schedule and manage your saved data here."
      />
    </>
  )
}
