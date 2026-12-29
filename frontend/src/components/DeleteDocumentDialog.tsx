import { useState } from 'react'
import { api } from '../api/client'
import { dangerButton, secondaryButton } from './buttonStyles'
import { Modal } from './Modal'

interface DeleteDocumentDialogProps {
  documentId: string
  documentTitle: string
  onClose: () => void
  onDeleted: () => void
}

export function DeleteDocumentDialog({
  documentId,
  documentTitle,
  onClose,
  onDeleted,
}: DeleteDocumentDialogProps) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete() {
    setDeleting(true)
    setError(null)
    try {
      await api.deleteDocument(documentId)
      onDeleted()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete this file.')
      setDeleting(false)
    }
  }

  return (
    <Modal title="Delete this file?" onClose={onClose}>
      <p className="mt-2 text-sm text-sage-600 dark:text-sage-400">
        &ldquo;{documentTitle}&rdquo; will be permanently deleted for you and everyone it is shared
        with.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" disabled={deleting} onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button
          type="button"
          disabled={deleting}
          onClick={() => void handleDelete()}
          className={dangerButton}
        >
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </Modal>
  )
}
