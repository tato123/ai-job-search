import { createFileRoute } from '@tanstack/react-router'
import { Briefcase } from 'lucide-react'
import { PageHeader, EmptyState } from '~/components'

// Job detail + "Generate application" pipeline land in Phase 2C.
export const Route = createFileRoute('/jobs/$jobId')({
  component: JobDetailPage,
})

function JobDetailPage() {
  const { jobId } = Route.useParams()
  return (
    <>
      <PageHeader
        title="Job details"
        description="The full posting, your match breakdown, and one-click application generation."
      />
      <EmptyState
        icon={Briefcase}
        title="Job details coming soon"
        description={`This is where the full posting for job "${jobId}" and its match breakdown will appear.`}
      />
    </>
  )
}
