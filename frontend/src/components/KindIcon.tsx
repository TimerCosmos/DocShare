import type { DocumentKind } from '../types/api'

/** A page with lines for documents, a grid for sheets. */
export function KindIcon({ kind }: { kind: DocumentKind }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 ${
        kind === 'sheet' ? 'text-amber-600 dark:text-amber-400' : 'text-brand-600 dark:text-brand-400'
      }`}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label={kind === 'sheet' ? 'Sheet' : 'Document'}
    >
      {kind === 'sheet' ? (
        <path d="M3 4h14v12H3zM3 8h14M3 12h14M8 4v12" />
      ) : (
        <path d="M5 2.5h7l3.5 3.5v11.5H5zM8 9h5M8 12h5M8 15h3" />
      )}
    </svg>
  )
}
