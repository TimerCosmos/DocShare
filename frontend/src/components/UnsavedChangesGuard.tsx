import { useEffect, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import type { Autosave } from '../hooks/useAutosave'

/** Saves before any in-app navigation, and asks first when that save does not go through. */
export function UnsavedChangesGuard({ autosave }: { autosave: Autosave }) {
  const { flush, discard, hasUnsavedChanges } = autosave
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && hasUnsavedChanges(),
  )
  const [saveFailed, setSaveFailed] = useState(false)

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    let active = true
    void flush().then((saved) => {
      if (!active) return
      if (saved) blocker.proceed()
      else setSaveFailed(true)
    })
    return () => {
      active = false
    }
  }, [blocker, flush])

  if (blocker.state !== 'blocked' || !saveFailed) return null

  function stay() {
    setSaveFailed(false)
    blocker.reset?.()
  }

  function leave() {
    discard()
    blocker.proceed?.()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-black/70"
    >
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <h2
          id="leave-dialog-title"
          className="text-base font-semibold text-slate-900 dark:text-slate-50"
        >
          Leave without saving?
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Your latest changes could not be saved. If you leave now, they will be lost.
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={leave}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-red-600 hover:bg-red-50 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/60"
          >
            Leave anyway
          </button>
          <button
            type="button"
            autoFocus
            onClick={stay}
            className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            Stay on page
          </button>
        </div>
      </div>
    </div>
  )
}
