import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Autosave } from '../hooks/useAutosave'
import { formatDateTime } from '../lib/formatDate'
import { canEdit } from '../lib/roles'
import type { DocumentDetail, DocumentVersion, DocumentVersionDetail } from '../types/api'
import { primaryButton, secondaryButton } from './buttonStyles'
import { Modal } from './Modal'
import { SheetPreview } from './SheetPreview'

interface HistoryTabProps {
  doc: DocumentDetail
  autosave: Autosave
  onRestored: () => Promise<void>
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong.'
}

export function HistoryTab({ doc, autosave, onRestored }: HistoryTabProps) {
  const [versions, setVersions] = useState<DocumentVersion[] | null>(null)
  const [preview, setPreview] = useState<DocumentVersionDetail | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { status } = autosave

  // Reload after each save, because a save adds to the history.
  useEffect(() => {
    if (status !== 'saved') return
    let active = true
    api
      .listVersions(doc.id)
      .then((list) => active && setVersions(list))
      .catch((err: unknown) => active && setError(errorText(err)))
    return () => {
      active = false
    }
  }, [doc.id, status])

  async function open(version: DocumentVersion) {
    setError(null)
    try {
      setPreview(await api.getVersion(doc.id, version.id))
    } catch (err: unknown) {
      setError(errorText(err))
    }
  }

  async function restore() {
    if (!preview) return
    setRestoring(true)
    setError(null)
    try {
      // Save what is on screen first, so that it stays in the history.
      if (!(await autosave.flush())) throw new Error('Save your latest changes first.')
      await api.restoreVersion(doc.id, preview.id, autosave.currentVersion())
      await onRestored()
    } catch (err: unknown) {
      setError(errorText(err))
      setRestoring(false)
      setPreview(null)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-sage-600 dark:text-sage-400">
        Edits by one person within 10 minutes are kept as one version. The last 50 are saved.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {versions?.length === 0 && (
        <p className="text-sm text-sage-500 dark:text-sage-400">
          The history starts with the first edit.
        </p>
      )}
      <ul className="space-y-1">
        {versions?.map((version, index) => (
          <li key={version.id}>
            <button
              type="button"
              onClick={() => void open(version)}
              className="w-full rounded-lg px-2.5 py-2 text-left text-sm hover:bg-sage-200 cursor-pointer dark:hover:bg-sage-800"
            >
              <span className="block font-medium text-sage-900 dark:text-sage-100">
                {formatDateTime(version.updated_at)}
                {index === 0 && ' (current)'}
              </span>
              <span className="text-xs text-sage-500 dark:text-sage-400">
                {version.author_name}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {preview && (
        <Modal
          wide
          title={`${preview.title}, ${formatDateTime(preview.updated_at)}`}
          onClose={() => setPreview(null)}
        >
          <div className="mt-4 max-h-[60vh] overflow-auto rounded-lg border border-sage-200 p-5 dark:border-sage-700">
            {preview.sheet_data ? (
              <SheetPreview sheet={preview.sheet_data} rows={30} columns={8} />
            ) : (
              <div className="doc-editor">
                {/* The server sanitizes every version when it is saved. */}
                <div className="tiptap" dangerouslySetInnerHTML={{ __html: preview.content_html }} />
              </div>
            )}
          </div>
          <div className="mt-5 flex justify-end gap-2.5">
            <button type="button" onClick={() => setPreview(null)} className={secondaryButton}>
              Close
            </button>
            {canEdit(doc.current_user_role) && preview.id !== versions?.[0]?.id && (
              <button
                type="button"
                disabled={restoring}
                onClick={() => void restore()}
                className={primaryButton}
              >
                {restoring ? 'Restoring…' : 'Restore this version'}
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
