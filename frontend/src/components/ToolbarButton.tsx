import type { ReactNode } from 'react'

interface ToolbarButtonProps {
  label: string
  title: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}

export function ToolbarButton({
  label,
  title,
  active = false,
  disabled = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={title}
      disabled={disabled}
      onMouseDown={(event) => {
        // Prevent losing editor text selection when clicking toolbar buttons
        event.preventDefault()
      }}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? 'bg-brand-100 text-brand-800 ring-1 ring-inset ring-brand-300 dark:bg-brand-950 dark:text-brand-200 dark:ring-brand-700'
          : 'text-sage-700 hover:bg-sage-100 dark:text-sage-300 dark:hover:bg-sage-800'
      }`}
    >
      {children}
    </button>
  )
}
