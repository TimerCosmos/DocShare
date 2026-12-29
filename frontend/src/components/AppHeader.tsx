import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AccountMenu } from './AccountMenu'
import { LogoMark } from './Logo'
import { NotificationBell } from './NotificationBell'
import { ThemeToggle } from './ThemeToggle'

interface AppHeaderProps {
  /** Hides the product name, leaving the logo as a link home. */
  compact?: boolean
  /** Fills the space between the logo and the account controls. */
  children?: ReactNode
  /** Page actions shown before the account controls. */
  actions?: ReactNode
}

export function AppHeader({ compact = false, children, actions }: AppHeaderProps) {
  return (
    <header className="shrink-0 border-b border-sage-200 bg-white print:hidden dark:border-sage-800 dark:bg-sage-900">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6">
        <Link
          to="/"
          aria-label="DocShare home"
          title="All documents"
          className="flex shrink-0 items-center gap-2.5 rounded-lg text-lg font-semibold text-sage-900 dark:text-sage-50"
        >
          <LogoMark />
          {!compact && <span className="hidden sm:inline">DocShare</span>}
        </Link>
        <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">{children}</div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {actions}
          <NotificationBell />
          <ThemeToggle />
          <AccountMenu />
        </div>
      </div>
    </header>
  )
}
