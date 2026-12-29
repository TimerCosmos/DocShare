import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { formatDateTime } from '../lib/formatDate'
import type { DocumentVersion, DocumentVersionDetail } from '../types/api'
import { primaryButton, secondaryButton } from './buttonStyles'
import { Modal } from './Modal'
import { SheetPreview } from './SheetPreview'
import { VersionChanges } from './VersionChanges'

interface VersionDialogProps {
  documentId: string
  /** Newest first. */
  versions: DocumentVersion[]
  version: DocumentVersion
  /** The version to compare with, or null to show the full version. */
  initialBaseId: string | null
  /** Missing when this version cannot be restored by this user. */
  onRestore?: () => Promise<void>
  onClose: () => void
}

function describe(version: DocumentVersion): string {
  return `${formatDateTime(version.updated_at)}, ${version.author_name}`
}

export function VersionDialog({
  documentId,
  versions,
  version,
  initialBaseId,
  onRestore,
  onClose,
}: VersionDialogProps) {
  const [baseId, setBaseId] = useState(initialBaseId)
  const [details, setDetails] = useState<Record<string, DocumentVersionDetail>>({})
  const [error, setError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)

  useEffect(() => {
    let active = true
    const ids = baseId ? [version.id, baseId] : [version.id]
    Promise.all(ids.map((id) => api.getVersion(documentId, id)))
      .then((loaded) => {
        if (!active) return
        setDetails((known) => ({
          ...known,
          ...Object.fromEntries(loaded.map((detail) => [detail.id, detail])),
        }))
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load this version.')
      })
    return () => {
      active = false
    }
  }, [documentId, version.id, baseId])

  async function handleRestore() {
    if (!onRestore) return
    setRestoring(true)
    setError(null)
    try {
      await onRestore()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not restore this version.')
      setRestoring(false)
    }
  }

  const shown = details[version.id]
  const base = baseId ? details[baseId] : undefined
  const position = (id: string) => versions.findIndex((item) => item.id === id)
  const baseIsOlder = baseId !== null && position(baseId) > position(version.id)

  return (
    <Modal wide title={describe(version)} onClose={onClose}>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-sage-700 dark:text-sage-300">
        Compare with
        <select
          value={baseId ?? ''}
          onChange={(event) => setBaseId(event.target.value || null)}
          className="min-w-0 rounded-lg border border-sage-300 bg-white px-2.5 py-1.5 text-sm text-sage-900 cursor-pointer dark:border-sage-700 dark:bg-sage-800 dark:text-sage-100"
        >
          <option value="">Nothing, show the full version</option>
          {versions.map(
            (item, index) =>
              item.id !== version.id && (
                <option key={item.id} value={item.id}>
                  {describe(item)}
                  {index === 0 && ' (current)'}
                  {index === position(version.id) + 1 && ' (previous)'}
                </option>
              ),
          )}
        </select>
      </label>

      <div className="mt-3 max-h-[60vh] min-h-32 overflow-auto rounded-lg border border-sage-200 p-5 dark:border-sage-700">
        {!shown || (baseId && !base) ? (
          <p className="text-sm text-sage-500 dark:text-sage-400">{!error && 'Loading…'}</p>
        ) : base ? (
          <VersionChanges older={baseIsOlder ? base : shown} newer={baseIsOlder ? shown : base} />
        ) : shown.sheet_data ? (
          <SheetPreview sheet={shown.sheet_data} rows={30} columns={8} />
        ) : (
          <div className="doc-editor">
            {/* The server sanitizes every version when it is saved. */}
            <div className="tiptap" dangerouslySetInnerHTML={{ __html: shown.content_html }} />
          </div>
        )}
      </div>
      {base && (
        <p className="mt-2 text-xs text-sage-600 dark:text-sage-400">
          Green was added and red was removed, going from the older version to the newer one.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Close
        </button>
        {onRestore && (
          <button
            type="button"
            disabled={restoring}
            onClick={() => void handleRestore()}
            className={primaryButton}
          >
            {restoring ? 'Restoring…' : 'Restore this version'}
          </button>
        )}
      </div>
    </Modal>
  )
}
