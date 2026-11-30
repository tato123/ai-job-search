import type { ReactNode } from 'react'
import { Sidebar } from './Sidebar'

/**
 * App shell (SPEC §7): fixed 232px sidebar + a scrolling content area.
 * Content is centered with a max width of 1100px and 32px page gutters.
 */
export function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas">
      <Sidebar />
      <main className="ml-sidebar min-h-screen">
        <div className="mx-auto w-full max-w-content px-gutter py-10">
          {children}
        </div>
      </main>
    </div>
  )
}
