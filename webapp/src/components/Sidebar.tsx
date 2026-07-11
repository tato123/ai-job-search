import { Link } from '@tanstack/react-router'
import { Home, User, FolderKanban, Settings, Compass } from 'lucide-react'
import type { LucideProps } from 'lucide-react'
import type { ComponentType } from 'react'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<LucideProps>
  /** Only mark active on exact match (used for the "/" feed root). */
  exact?: boolean
}

// Primary nav (SPEC §7). Human labels, no jargon.
const primaryNav: NavItem[] = [
  { to: '/', label: 'Job Feed', icon: Home, exact: true },
  { to: '/profile', label: 'Profile', icon: User },
  { to: '/applications', label: 'Applications', icon: FolderKanban },
]

const linkBase =
  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors'

function NavLink({ item }: { item: NavItem }) {
  const Icon = item.icon
  return (
    <Link
      to={item.to}
      activeOptions={{ exact: item.exact ?? false }}
      className={linkBase}
      activeProps={{ className: 'bg-accent-soft text-accent-text' }}
      inactiveProps={{ className: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900' }}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
      {item.label}
    </Link>
  )
}

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 flex w-sidebar flex-col border-r border-border bg-white">
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white">
          <Compass className="h-5 w-5" strokeWidth={2} />
        </div>
        <span className="text-lg font-semibold tracking-tight text-zinc-900">
          JobPilot
        </span>
      </div>

      {/* Primary nav */}
      <nav className="flex flex-1 flex-col gap-1 px-3 py-2">
        {primaryNav.map((item) => (
          <NavLink key={item.to} item={item} />
        ))}
      </nav>

      {/* Settings pinned to the bottom */}
      <div className="border-t border-border px-3 py-3">
        <NavLink item={{ to: '/settings', label: 'Settings', icon: Settings }} />
      </div>
    </aside>
  )
}
