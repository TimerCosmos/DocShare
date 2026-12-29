import type { ReactNode } from 'react'
import { useTheme, type ThemePreference } from '../context/ThemeContext'

const OPTIONS: { value: ThemePreference; label: string; icon: ReactNode }[] = [
  {
    value: 'light',
    label: 'Light theme',
    icon: (
      <>
        <circle cx="10" cy="10" r="3.5" />
        <path d="M10 2.5v1.75M10 15.75v1.75M4.7 4.7l1.25 1.25M14.05 14.05l1.25 1.25M2.5 10h1.75M15.75 10h1.75M4.7 15.3l1.25-1.25M14.05 5.95l1.25-1.25" />
      </>
    ),
  },
  {
    value: 'system',
    label: 'Match system theme',
    icon: <path d="M3 4.5h14v9H3zM7.5 16.5h5M10 13.5v3" />,
  },
  {
    value: 'dark',
    label: 'Dark theme',
    icon: <path d="M16.2 12.6A6.5 6.5 0 0 1 7.4 3.8a6.5 6.5 0 1 0 8.8 8.8Z" />,
  },
]

export function ThemeToggle() {
  const { preference, setPreference } = useTheme()

  return (
    <div
      role="group"
      aria-label="Theme"
      className="flex rounded-lg bg-sage-100 p-0.5 dark:bg-sage-800"
    >
      {OPTIONS.map(({ value, label, icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={preference === value}
          title={label}
          onClick={() => setPreference(value)}
          className={`flex h-7 w-7 items-center justify-center rounded-md cursor-pointer ${
            preference === value
              ? 'bg-white text-brand-700 shadow-xs dark:bg-sage-600 dark:text-white'
              : 'text-sage-500 hover:text-sage-900 dark:text-sage-400 dark:hover:text-sage-100'
          }`}
        >
          <svg
            className="h-4 w-4"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {icon}
          </svg>
        </button>
      ))}
    </div>
  )
}
