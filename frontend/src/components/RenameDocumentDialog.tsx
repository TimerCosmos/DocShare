import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../api/client'
import type { DocumentSummary } from '../types/api'
import { primaryButton, secondaryButton } from './buttonStyles'
import { Modal } from './Modal'

interface RenameDocumentDialogProps {
  doc: DocumentSummary
  onClose: () => void
  onRenamed: (updated: DocumentSummary) => void
}

export function RenameDocumentDialog({ doc, onClose, onRenamed }: RenameDocumentDialogProps) {
  const [title, setTitle] = useState(doc.title)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      onRenamed(await api.updateDocument(doc.id, { title, version: doc.version }))
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setError('Someone just changed this document. Refresh the page and try again.')
      } else {
        setError(err instanceof Error ? err.message : 'Could not rename document.')
      }
      setSaving(false)
    }
  }

  return (
    <Modal title="Rename document" onClose={onClose}>
      <form onSubmit={(event) => void handleSubmit(event)} className="mt-4">
        <input
          type="text"
          aria-label="Document title"
          autoFocus
          maxLength={200}
          value={title}
          disabled={saving}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Untitled document"
          className="w-full rounded-lg border border-sage-300 bg-white px-3 py-2 text-sm text-sage-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-sage-700 dark:bg-sage-800 dark:text-sage-100"
        />
        {error && (
          <p role="alert" className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" disabled={saving} onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
