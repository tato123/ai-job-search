import { createFileRoute } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { PageHeader, EmptyState, Button } from '~/components'

// Job Feed — full behaviour lands in Phase 2B.
export const Route = createFileRoute('/')({
  component: FeedPage,
})

function FeedPage() {
  return (
    <>
      <PageHeader
        title="Job Feed"
        description="Jobs matched to your profile, sorted by how well they fit."
        actions={<Button leftIcon={<Search className="h-4 w-4" />}>Scan for new jobs</Button>}
      />
      <EmptyState
        icon={Search}
        title="No jobs to show yet"
        description="Upload your resume to get started, then scan for new jobs that match your profile."
        action={
          <Button
            variant="primary"
            onClick={() => {
              window.location.href = '/profile'
            }}
          >
            Upload your resume
          </Button>
        }
      />
    </>
  )
}
