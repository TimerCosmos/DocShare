import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { Autosave } from '../hooks/useAutosave'
import { formatDateTime } from '../lib/formatDate'
import { canEdit } from '../lib/roles'
import type { DocumentDetail, DocumentVersion } from '../types/api'
import { Menu, MenuItem } from './Menu'
import { VersionDialog } from './VersionDialog'

interface HistoryTabProps {
  doc: DocumentDetail
  autosave: Autosave
  onRestored: () => Promise<void>
}

export function HistoryTab({ doc, autosave, onRestored }: HistoryTabProps) {
  const [versions, setVersions] = useState<DocumentVersion[] | null>(null)
  const [opened, setOpened] = useState<{ version: DocumentVersion; baseId: string | null } | null>(
    null,
  )
  const [error, setError] = useState<string | null>(null)
  const { status } = autosave

  // Reload after each save, because a save adds to the history.
  useEffect(() => {
    if (status !== 'saved') return
    let active = true
    api
      .listVersions(doc.id)
      .then((list) => active && setVersions(list))
      .catch(
        (err: unknown) =>
          active && setError(err instanceof Error ? err.message : 'Could not load the history.'),
      )
    return () => {
      active = false
    }
  }, [doc.id, status])

  async function restore(version: DocumentVersion) {
    // Save what is on screen first, so that it stays in the history.
    if (!(await autosave.flush())) throw new Error('Save your latest changes first.')
    await api.restoreVersion(doc.id, version.id, autosave.currentVersion())
    await onRestored()
  }

  const current = versions?.[0]

  return (
    <div className="space-y-3">
      <p className="text-sm text-sage-600 dark:text-sage-400">
        Click a version to see what changed. Edits by one person within 10 minutes count as one
        version, and the last 50 are kept.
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
        {versions?.map((version, index) => {
          const previousId = versions[index + 1]?.id ?? null
          return (
            <li key={version.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setOpened({ version, baseId: previousId })}
                className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-sage-200 cursor-pointer dark:hover:bg-sage-800"
              >
                <span className="block font-medium text-sage-900 dark:text-sage-100">
                  {formatDateTime(version.updated_at)}
                  {index === 0 && ' (current)'}
                </span>
                <span className="text-xs text-sage-500 dark:text-sage-400">
                  {version.author_name}
                </span>
              </button>
              <Menu
                label={`Actions for ${formatDateTime(version.updated_at)}`}
                triggerClassName="flex h-8 w-8 items-center justify-center rounded-lg text-sage-600 hover:bg-sage-200 cursor-pointer dark:text-sage-300 dark:hover:bg-sage-800"
                trigger="⋮"
              >
                {(close) => {
                  const show = (baseId: string | null) => () => {
                    close()
                    setOpened({ version, baseId })
                  }
                  return (
                    <>
                      {previousId && (
                        <MenuItem onSelect={show(previousId)}>Compare with previous</MenuItem>
                      )}
                      {current && index > 0 && (
                        <MenuItem onSelect={show(current.id)}>Compare with current</MenuItem>
                      )}
                      <MenuItem onSelect={show(null)}>View full version</MenuItem>
                    </>
                  )
                }}
              </Menu>
            </li>
          )
        })}
      </ul>

      {opened && versions && (
        <VersionDialog
          documentId={doc.id}
          versions={versions}
          version={opened.version}
          initialBaseId={opened.baseId}
          onRestore={
            canEdit(doc.current_user_role) && opened.version.id !== current?.id
              ? () => restore(opened.version)
              : undefined
          }
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  )
}
