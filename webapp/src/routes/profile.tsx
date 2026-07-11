import { createFileRoute } from '@tanstack/react-router'
import { UserRound } from 'lucide-react'
import { PageHeader, EmptyState, Button } from '~/components'

// Profile — upload + extraction + editable form land in Phase 2A.
export const Route = createFileRoute('/profile')({
  component: ProfilePage,
})

function ProfilePage() {
  return (
    <>
      <PageHeader
        title="Profile"
        description="Upload your resume and we'll pull out your experience, skills, and preferences."
      />
      <EmptyState
        icon={UserRound}
        title="Upload your resume to get started"
        description="Drag and drop a PDF, TXT, or Markdown file. We'll extract your details into an editable profile."
        action={<Button>Choose a file</Button>}
      />
    </>
  )
}
