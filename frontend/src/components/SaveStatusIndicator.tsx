import type { SaveStatus } from '../hooks/useAutosave'

interface SaveStatusIndicatorProps {
  status: SaveStatus
  errorDetail: string | null
  onRetry: () => void
}

const LABELS: Record<Exclude<SaveStatus, 'error'>, string> = {
  saved: 'Saved',
  dirty: 'Unsaved changes',
  saving: 'Saving',
  conflict: 'Conflict',
}

export function SaveStatusIndicator({ status, errorDetail, onRetry }: SaveStatusIndicatorProps) {
  return (
    <div className="shrink-0 text-xs text-sage-500 dark:text-sage-400" aria-live="polite">
      {status === 'error' ? (
        <span className="flex items-center gap-2 text-red-600 dark:text-red-400">
          <span title={errorDetail ?? undefined}>Couldn&apos;t save</span>
          <button type="button" onClick={onRetry} className="font-medium underline cursor-pointer">
            Retry
          </button>
        </span>
      ) : (
        <span
          className={
            status === 'saved'
              ? 'text-brand-700 dark:text-brand-300'
              : status === 'conflict'
                ? 'font-medium text-amber-800 dark:text-amber-300'
                : undefined
          }
        >
          {LABELS[status]}
        </span>
      )}
    </div>
  )
}
