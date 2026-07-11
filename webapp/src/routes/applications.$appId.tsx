import { createFileRoute } from '@tanstack/react-router'
import { FileText } from 'lucide-react'
import { PageHeader, EmptyState } from '~/components'

// Application view (PDF previews, ATS report, download) lands in Phase 2C.
export const Route = createFileRoute('/applications/$appId')({
  component: ApplicationDetailPage,
})

function ApplicationDetailPage() {
  const { appId } = Route.useParams()
  return (
    <>
      <PageHeader
        title="Your application"
        description="Preview your tailored CV and cover letter, review the ATS check, and download to apply."
      />
      <EmptyState
        icon={FileText}
        title="Application preview coming soon"
        description={`This is where the generated documents and ATS report for application "${appId}" will appear.`}
      />
    </>
  )
}
