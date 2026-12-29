import { useEffect, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import type { Autosave } from '../hooks/useAutosave'
import { primaryButton, secondaryButton } from './buttonStyles'
import { Modal } from './Modal'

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
    <Modal title="Leave without saving?" onClose={stay}>
      <p className="mt-2 text-sm text-sage-600 dark:text-sage-400">
        Your latest changes could not be saved. If you leave now, they will be lost.
      </p>
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" onClick={leave} className={secondaryButton}>
          Leave anyway
        </button>
        <button type="button" autoFocus onClick={stay} className={primaryButton}>
          Stay on page
        </button>
      </div>
    </Modal>
  )
}
