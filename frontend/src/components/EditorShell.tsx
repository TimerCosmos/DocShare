import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import type { Autosave } from '../hooks/useAutosave'
import { canComment, canEdit } from '../lib/roles'
import type { DocumentDetail, DocumentKind } from '../types/api'
import { AppHeader } from './AppHeader'
import { primaryButton, secondaryButton } from './buttonStyles'
import type { Annotations } from './CommentsTab'
import { DeleteDocumentDialog } from './DeleteDocumentDialog'
import { SaveStatusIndicator } from './SaveStatusIndicator'
import { ShareDialog } from './ShareDialog'
import { SidePanel } from './SidePanel'
import { UnsavedChangesGuard } from './UnsavedChangesGuard'

interface EditorShellProps {
  doc: DocumentDetail
  autosave: Autosave
  /** The user's current text, offered when someone else's save wins. */
  getPlainText: () => string
  renderExport: (title: string) => ReactNode
  annotations: Annotations
  /** Shown in the Details tab of the side panel. */
  details: ReactNode
  onReloadRequested: () => Promise<void>
  children: ReactNode
}

function normalizeTitle(raw: string, kind: DocumentKind): string {
  return raw.trim().slice(0, 200).trim() || `Untitled ${kind}`
}

/** The header, sharing, deletion and save handling that documents and sheets have in common. */
export function EditorShell({
  doc,
  autosave,
  getPlainText,
  renderExport,
  annotations,
  details,
  onReloadRequested,
  children,
}: EditorShellProps) {
  const navigate = useNavigate()
  const { user } = useAuth()

  const role = doc.current_user_role
  const isOwner = role === 'owner'
  const canManageShares = isOwner || role === 'manager'
  const mayEdit = canEdit(role)

  const [title, setTitle] = useState(doc.title)
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [copiedConflict, setCopiedConflict] = useState(false)
  const [reloadingConflict, setReloadingConflict] = useState(false)
  const [reloadError, setReloadError] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(
    () => doc.kind === 'document' && window.matchMedia('(min-width: 80rem)').matches,
  )
  const [shareOpen, setShareOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const titleInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    document.title = `${normalizeTitle(title, doc.kind)} — DocShare`
  }, [title, doc.kind])

  // A click on a highlight opens the panel at its comment.
  const { activeId } = annotations.comments
  useEffect(() => {
    if (activeId) setPanelOpen(true)
  }, [activeId])

  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus()
      titleInputRef.current.select()
    }
  }, [isEditingTitle])

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle)
    autosave.update({ title: normalizeTitle(nextTitle, doc.kind) })
  }

  function finishTitleEditing() {
    setIsEditingTitle(false)
    setTitle(normalizeTitle(title, doc.kind))
    void autosave.flush()
  }

  async function handleConflictReload() {
    setReloadingConflict(true)
    setReloadError(null)
    try {
      await onReloadRequested()
    } catch (err: unknown) {
      setReloadError(err instanceof Error ? err.message : 'Could not reload.')
      setReloadingConflict(false)
    }
  }

  async function handleCopyMyVersion() {
    const exportText = `${normalizeTitle(title, doc.kind)}\n\n${getPlainText()}`
    try {
      await navigator.clipboard.writeText(exportText)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = exportText
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    setCopiedConflict(true)
    window.setTimeout(() => setCopiedConflict(false), 2500)
  }

  return (
    <div className="flex h-dvh flex-col bg-sage-100 print:block print:h-auto print:bg-white dark:bg-sage-950">
      <AppHeader
        compact
        actions={
          <>
            <button
              type="button"
              aria-expanded={panelOpen}
              onClick={() => setPanelOpen((prev) => !prev)}
              className={secondaryButton}
            >
              Comments
              {annotations.comments.open.length > 0 && ` (${annotations.comments.open.length})`}
            </button>
            {renderExport(title)}
            {canManageShares && (
              <button type="button" onClick={() => setShareOpen(true)} className={primaryButton}>
                Share
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className={secondaryButton}
              >
                Delete
              </button>
            )}
          </>
        }
      >
        <Link
          to="/"
          className="shrink-0 rounded-lg px-2 py-1.5 text-sm font-medium text-sage-600 hover:bg-sage-100 hover:text-sage-900 dark:text-sage-300 dark:hover:bg-sage-800 dark:hover:text-sage-50"
        >
          ← Home
        </Link>
        {mayEdit && isEditingTitle ? (
          <input
            ref={titleInputRef}
            type="text"
            value={title}
            maxLength={200}
            aria-label="Document title"
            onChange={(event) => handleTitleChange(event.target.value)}
            onBlur={finishTitleEditing}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === 'Escape') {
                event.preventDefault()
                finishTitleEditing()
              }
            }}
            className="w-full max-w-xl rounded-md border border-brand-500 bg-white px-2 py-1 text-base font-semibold text-sage-900 focus:outline-none focus:ring-2 focus:ring-brand-500/30 dark:bg-sage-800 dark:text-sage-50"
          />
        ) : mayEdit ? (
          <button
            type="button"
            onClick={() => setIsEditingTitle(true)}
            title="Click to rename"
            className="min-w-0 truncate rounded-md px-2 py-1 text-left text-base font-semibold text-sage-900 hover:bg-sage-100 cursor-text dark:text-sage-50 dark:hover:bg-sage-800"
          >
            {title}
          </button>
        ) : (
          <span className="min-w-0 truncate px-2 py-1 text-base font-semibold text-sage-900 dark:text-sage-50">
            {title}
          </span>
        )}
        {mayEdit && (
          <SaveStatusIndicator
            status={autosave.status}
            errorDetail={autosave.errorDetail}
            onRetry={() => void autosave.flush()}
          />
        )}
        {!isOwner && (
          <span className="hidden shrink-0 text-xs text-sage-500 md:inline dark:text-sage-400">
            Shared by {doc.owner_name}
          </span>
        )}
      </AppHeader>

      {autosave.status === 'conflict' && (
        <div
          role="alert"
          className="shrink-0 border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-semibold">This {doc.kind} changed elsewhere.</span>{' '}
              <span className="text-amber-800 dark:text-amber-200">
                {reloadError ?? 'Autosave is paused so nothing is overwritten.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyMyVersion()}
                className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer dark:border-amber-700 dark:bg-sage-900 dark:text-amber-200 dark:hover:bg-amber-900/50"
              >
                {copiedConflict ? 'Copied!' : 'Copy my version'}
              </button>
              <button
                type="button"
                disabled={reloadingConflict}
                onClick={() => void handleConflictReload()}
                className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60 cursor-pointer dark:bg-amber-500 dark:text-sage-950 dark:hover:bg-amber-400"
              >
                {reloadingConflict ? 'Reloading…' : 'Reload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {!mayEdit && (
        <p className="shrink-0 border-b border-sage-200 bg-sage-50 px-4 py-2 text-center text-sm text-sage-600 print:hidden dark:border-sage-800 dark:bg-sage-900 dark:text-sage-400">
          {canComment(role)
            ? 'You can comment and suggest changes here, but not edit directly.'
            : `View only. Ask ${doc.owner_name} if you need to edit this ${doc.kind}.`}
        </p>
      )}

      <div className="relative flex min-h-0 flex-1 print:block">
        <div className="flex min-w-0 flex-1 flex-col print:block">{children}</div>
        {panelOpen && (
          <SidePanel
            doc={doc}
            autosave={autosave}
            annotations={annotations}
            details={details}
            onReloadRequested={onReloadRequested}
          />
        )}
      </div>

      <UnsavedChangesGuard autosave={autosave} />

      {shareOpen && user && (
        <ShareDialog
          documentId={doc.id}
          documentTitle={title}
          owner={{
            id: doc.owner_id,
            name: doc.owner_name,
            email: doc.owner_email,
          }}
          currentUserId={user.id}
          onClose={() => setShareOpen(false)}
        />
      )}

      {confirmDeleteOpen && (
        <DeleteDocumentDialog
          documentId={doc.id}
          documentTitle={title}
          onClose={() => setConfirmDeleteOpen(false)}
          onDeleted={() => {
            autosave.discard()
            navigate('/', { replace: true })
          }}
        />
      )}
    </div>
  )
}
