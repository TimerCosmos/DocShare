import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import { EditorToolbar } from '../components/EditorToolbar'
import { NotificationBell } from '../components/NotificationBell'
import { ShareDialog } from '../components/ShareDialog'
import { ThemeToggle } from '../components/ThemeToggle'
import { UnsavedChangesGuard } from '../components/UnsavedChangesGuard'
import { useAuth } from '../context/AuthContext'
import { useAutosave } from '../hooks/useAutosave'
import type { DocumentDetail } from '../types/api'

function normalizeDisplayTitle(raw: string): string {
  const trimmed = raw.trim().slice(0, 200).trim()
  return trimmed || 'Untitled document'
}

interface DocumentEditorProps {
  initialDoc: DocumentDetail
  onReloadRequested: () => Promise<void>
}

function DocumentEditor({ initialDoc, onReloadRequested }: DocumentEditorProps) {
  const navigate = useNavigate()
  const { user } = useAuth()

  const role = initialDoc.current_user_role
  const isOwner = role === 'owner'
  const canManageShares = role === 'owner' || role === 'manager'
  const canEdit = role !== 'viewer'

  const [title, setTitle] = useState(initialDoc.title)
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [copiedConflict, setCopiedConflict] = useState(false)
  const [reloadingConflict, setReloadingConflict] = useState(false)
  const [reloadError, setReloadError] = useState<string | null>(null)

  const [shareOpen, setShareOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const docId = initialDoc.id
  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const autosave = useAutosave({
    documentId: docId,
    initialDraft: {
      title: initialDoc.title,
      contentHtml: initialDoc.content_html || '<p></p>',
    },
    initialVersion: initialDoc.version,
    enabled: canEdit,
  })
  const { status: saveStatus, errorDetail: saveErrorDetail } = autosave

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: !canEdit },
      }),
    ],
    editable: canEdit,
    content: initialDoc.content_html || '<p></p>',
    onCreate({ editor: createdEditor }) {
      // Tiptap may normalize stored HTML; that alone is not an unsaved change.
      autosave.setBaseline({ contentHtml: createdEditor.getHTML() })
    },
    onUpdate({ editor: activeEditor }) {
      autosave.update({ contentHtml: activeEditor.getHTML() })
    },
  })

  useEffect(() => {
    document.title = `${title || 'Untitled document'} — DocShare`
  }, [title])

  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus()
      titleInputRef.current.select()
    }
  }, [isEditingTitle])

  function handleTitleChange(nextTitle: string) {
    setTitle(nextTitle)
    autosave.update({ title: normalizeDisplayTitle(nextTitle) })
  }

  function finishTitleEditing() {
    setIsEditingTitle(false)
    setTitle(normalizeDisplayTitle(title))
    void autosave.flush()
  }

  async function handleConflictReload() {
    setReloadingConflict(true)
    setReloadError(null)
    try {
      await onReloadRequested()
    } catch (err: unknown) {
      setReloadError(err instanceof Error ? err.message : 'Failed to reload document.')
      setReloadingConflict(false)
    }
  }

  async function handleCopyMyVersion() {
    const plainText = editor ? editor.getText() : ''
    const exportText = `${normalizeDisplayTitle(title)}\n\n${plainText}`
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

  async function handleDeleteConfirmed() {
    setDeleting(true)
    setDeleteError(null)
    try {
      await api.deleteDocument(docId)
      autosave.discard()
      navigate('/', { replace: true })
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete document.')
      setDeleting(false)
    }
  }

  const roleLabel =
    role === 'viewer' ? 'View only' : role === 'manager' ? 'Manager' : 'Editor'

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Link
              to="/"
              className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-50"
            >
              ← Documents
            </Link>

            <span className="h-5 w-px bg-slate-200 shrink-0 dark:bg-slate-700" aria-hidden="true" />

            <div className="min-w-0 flex-1">
              {canEdit && isEditingTitle ? (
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
                  className="w-full max-w-md rounded-md border border-blue-400 bg-white px-2.5 py-1 text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-blue-500 dark:bg-slate-800 dark:text-slate-50"
                />
              ) : canEdit ? (
                <button
                  type="button"
                  onClick={() => setIsEditingTitle(true)}
                  title="Click to rename document"
                  className="max-w-full truncate rounded-md px-2 py-1 text-left text-base font-semibold text-slate-900 hover:bg-slate-100 cursor-text dark:text-slate-50 dark:hover:bg-slate-800"
                >
                  {title || 'Untitled document'}
                </button>
              ) : (
                <span className="block max-w-full truncate px-2 py-1 text-base font-semibold text-slate-900 dark:text-slate-50">
                  {title || 'Untitled document'}
                </span>
              )}
            </div>

            {canEdit && (
              <div className="shrink-0 text-xs" aria-live="polite">
                {saveStatus === 'saving' && (
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500" />
                    Saving
                  </span>
                )}
                {saveStatus === 'saved' && (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
                    Saved
                  </span>
                )}
                {saveStatus === 'dirty' && (
                  <span className="text-slate-400 dark:text-slate-500">Unsaved changes</span>
                )}
                {saveStatus === 'conflict' && (
                  <span className="font-medium text-amber-700 dark:text-amber-400">Conflict</span>
                )}
                {saveStatus === 'error' && (
                  <span className="inline-flex items-center gap-2 text-red-600 dark:text-red-400">
                    <span title={saveErrorDetail ?? undefined}>Couldn&apos;t save</span>
                    <button
                      type="button"
                      onClick={() => void autosave.flush()}
                      className="rounded border border-red-300 bg-red-50 px-2 py-0.5 font-medium text-red-700 hover:bg-red-100 cursor-pointer dark:border-red-800 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/60"
                    >
                      Retry
                    </button>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <NotificationBell />
            <ThemeToggle />
            {!isOwner && (
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {roleLabel} · Shared by {initialDoc.owner_name}
              </span>
            )}
            {canManageShares && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 cursor-pointer"
              >
                Share
              </button>
            )}
            {isOwner && (
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null)
                  setConfirmDeleteOpen(true)
                }}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 hover:border-red-200 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:border-red-900 dark:hover:bg-red-950/60"
              >
                Delete
              </button>
            )}
          </div>
        </div>
      </header>

      {saveStatus === 'conflict' && (
        <div
          role="alert"
          className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-100"
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-semibold">This document changed elsewhere.</span>{' '}
              <span className="text-amber-800 dark:text-amber-200">
                {reloadError ?? 'Autosave is paused so nothing is overwritten.'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyMyVersion()}
                className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-900/50"
              >
                {copiedConflict ? 'Copied!' : 'Copy my version'}
              </button>
              <button
                type="button"
                disabled={reloadingConflict}
                onClick={() => void handleConflictReload()}
                className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60 cursor-pointer dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
              >
                {reloadingConflict ? 'Reloading…' : 'Reload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {canEdit ? (
        <EditorToolbar editor={editor} />
      ) : (
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-center text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          View only — you can read this document, but editing requires Editor, Manager, or Owner access.
        </div>
      )}

      <main className="flex-1 px-4 py-8 sm:px-6">
        <div
          onClick={(event) => {
            if (canEdit && event.target === event.currentTarget && editor) {
              editor.commands.focus('end')
            }
          }}
          className={`doc-editor mx-auto w-full max-w-[816px] min-h-[960px] rounded-sm border border-slate-200 bg-white px-8 py-10 shadow-sm sm:px-16 sm:py-14 dark:border-slate-800 dark:bg-slate-900 ${
            canEdit ? 'cursor-text' : 'cursor-default'
          }`}
        >
          <EditorContent editor={editor} />
        </div>
      </main>

      <UnsavedChangesGuard autosave={autosave} />

      {shareOpen && user && (
        <ShareDialog
          documentId={docId}
          documentTitle={title}
          owner={{
            id: initialDoc.owner_id,
            name: initialDoc.owner_name,
            email: initialDoc.owner_email,
          }}
          currentUserId={user.id}
          onClose={() => setShareOpen(false)}
        />
      )}

      {confirmDeleteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-black/70"
          onClick={() => {
            if (!deleting) setConfirmDeleteOpen(false)
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="delete-dialog-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Delete document?
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              &ldquo;{title || 'Untitled document'}&rdquo; and all of its shares will be permanently
              deleted.
            </p>
            {deleteError && (
              <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
                {deleteError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteConfirmed()}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function EditorPage() {
  const { id } = useParams<{ id: string }>()
  const [doc, setDoc] = useState<DocumentDetail | null>(null)
  const [reloadEpoch, setReloadEpoch] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null)

  const loadDocument = useCallback(async () => {
    if (!id) {
      setLoadError({ status: 404, message: 'Document not found.' })
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    try {
      const fetched = await api.getDocument(id)
      setDoc(fetched)
      setReloadEpoch((prev) => prev + 1)
    } catch (err: unknown) {
      const status = err instanceof ApiError ? err.status : 0
      const message =
        status === 404
          ? 'This document does not exist or you do not have access to it.'
          : err instanceof Error
            ? err.message
            : 'Failed to load document.'
      setLoadError({ status, message })
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadDocument()
  }, [loadDocument])

  const handleReload = useCallback(async () => {
    if (!id) return
    const latest = await api.getDocument(id)
    setDoc(latest)
    setReloadEpoch((prev) => prev + 1)
  }, [id])

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950">
        <div className="border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex max-w-5xl items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="h-5 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-6 w-52 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="h-8 w-32 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
        <div className="mx-auto mt-8 max-w-[816px] px-4">
          <div className="min-h-[640px] animate-pulse rounded-sm border border-slate-200 bg-white p-12 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="h-7 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="mt-6 space-y-3">
              <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
              <div className="h-4 w-5/6 rounded bg-slate-100 dark:bg-slate-800/60" />
              <div className="h-4 w-4/6 rounded bg-slate-100 dark:bg-slate-800/60" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadError || !doc) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            {loadError?.status === 404 ? 'Document not found' : 'Unable to open document'}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {loadError?.message ?? 'Something went wrong.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <Link
              to="/"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Back to documents
            </Link>
            {loadError?.status !== 404 && (
              <button
                type="button"
                onClick={() => void loadDocument()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      </main>
    )
  }

  return (
    <DocumentEditor
      key={`${doc.id}:${reloadEpoch}`}
      initialDoc={doc}
      onReloadRequested={handleReload}
    />
  )
}
