import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useDismiss } from '../hooks/useDismiss'

interface MenuProps {
  label: string
  trigger: ReactNode
  triggerClassName: string
  align?: 'left' | 'right'
  children: (close: () => void) => ReactNode
}

export function Menu({ label, trigger, triggerClassName, align = 'right', children }: MenuProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(containerRef, open, close)

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        // Keeps the text selected in the editor while its menus are used.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((prev) => !prev)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} top-full z-40 mt-1.5 min-w-48 rounded-xl border border-sage-200 bg-white py-1.5 shadow-xl dark:border-sage-700 dark:bg-sage-900`}
        >
          {children(close)}
        </div>
      )}
    </div>
  )
}

interface MenuItemProps {
  onSelect: () => void
  danger?: boolean
  hint?: string
  children: ReactNode
}

export function MenuItem({ onSelect, danger = false, hint, children }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onSelect}
      className={`block w-full px-3.5 py-2 text-left text-sm cursor-pointer ${
        danger
          ? 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60'
          : 'text-sage-700 hover:bg-sage-100 dark:text-sage-200 dark:hover:bg-sage-800'
      }`}
    >
      {children}
      {hint && <span className="block text-xs text-sage-500 dark:text-sage-400">{hint}</span>}
    </button>
  )
}
