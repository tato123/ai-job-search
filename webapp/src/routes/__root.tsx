import type { ReactNode } from 'react'
import {
  Outlet,
  Link,
  createRootRoute,
  HeadContent,
  Scripts,
} from '@tanstack/react-router'
import { Compass } from 'lucide-react'
import { Layout, EmptyState, Button } from '~/components'
import appCss from '~/app.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'JobPilot' },
      {
        name: 'description',
        content:
          'JobPilot — find matching jobs, tailor your CV and cover letter, and track your applications.',
      },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  component: RootComponent,
  notFoundComponent: NotFound,
})

function NotFound() {
  return (
    <EmptyState
      icon={Compass}
      title="We couldn't find that page"
      description="The job or application you're looking for may have been removed, or the link is out of date."
      action={
        <Link to="/">
          <Button variant="primary">Back to your job feed</Button>
        </Link>
      }
    />
  )
}

function RootComponent() {
  return (
    <RootDocument>
      <Layout>
        <Outlet />
      </Layout>
    </RootDocument>
  )
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
