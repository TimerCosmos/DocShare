/** Two overlapping pages: one document, passed from one person to another. */
export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="18" height="22" rx="4" className="fill-amber-400" />
      <rect
        x="9"
        y="7"
        width="20"
        height="22"
        rx="4"
        className="fill-brand-600 stroke-white dark:stroke-sage-900"
        strokeWidth="1.5"
      />
      <path
        d="M14.5 14.5h9M14.5 18.5h9M14.5 22.5h5"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}
