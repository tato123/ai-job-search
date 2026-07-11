import { createFileRoute } from '@tanstack/react-router'
import { FolderKanban } from 'lucide-react'
import { PageHeader, EmptyState, Button } from '~/components'

// Applications tracker table lands in Phase 2D.
export const Route = createFileRoute('/applications/')({
  component: ApplicationsPage,
})

function ApplicationsPage() {
  return (
    <>
      <PageHeader
        title="Applications"
        description="Every application you've generated, with its current status."
      />
      <EmptyState
        icon={FolderKanban}
        title="No applications yet"
        description="Once you generate a tailored CV and cover letter for a job, it will show up here so you can track its progress."
        action={
          <Button
            variant="secondary"
            onClick={() => {
              window.location.href = '/'
            }}
          >
            Browse your job feed
          </Button>
        }
      />
    </>
  )
}
