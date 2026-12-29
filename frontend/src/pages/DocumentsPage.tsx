import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import { DocumentRow } from '../components/DocumentRow'
import { NotificationBell } from '../components/NotificationBell'
import { ShareDialog } from '../components/ShareDialog'
import { ThemeToggle } from '../components/ThemeToggle'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import type { DocumentSummary } from '../types/api'

const MAX_IMPORT_BYTES = 2 * 1024 * 1024
const ALLOWED_IMPORT_EXTENSIONS = ['.txt', '.md', '.docx']

export function DocumentsPage() {
  const { user, logout } = useAuth()
  const { latestEventId } = useNotifications()
  const navigate = useNavigate()

  const [owned, setOwned] = useState<DocumentSummary[]>([])
  const [shared, setShared] = useState<DocumentSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null)
  const [shareTarget, setShareTarget] = useState<DocumentSummary | null>(null)
  const [renameTarget, setRenameTarget] = useState<DocumentSummary | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<DocumentSummary | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const renameInputRef = useRef<HTMLInputElement | null>(null)

  const loadDocuments = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true)
    setError(null)
    try {
      const data = await api.listDocuments()
      setOwned(data.owned)
      setShared(data.shared)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load documents.')
    } finally {
      if (showSpinner) setLoading(false)
    }
  }, [])

  useEffect(() => {
    document.title = 'Documents — DocShare'
    void loadDocuments(true)
  }, [loadDocuments])

  // Refresh lists automatically when a live share/role notification arrives
  useEffect(() => {
    if (latestEventId) {
      void loadDocuments(false)
    }
  }, [latestEventId, loadDocuments])

  useEffect(() => {
    if (renameTarget && renameInputRef.current) {
      renameInputRef.current.focus()
      renameInputRef.current.select()
    }
  }, [renameTarget])

  async function handleCreate() {
    setCreating(true)
    setActionError(null)
    try {
      const doc = await api.createDocument({})
      navigate(`/documents/${doc.id}`)
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Could not create document.')
      setCreating(false)
    }
  }

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setActionError(null)
    const lowerName = file.name.toLowerCase()
    const hasAllowedExt = ALLOWED_IMPORT_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
    if (!hasAllowedExt) {
      setActionError('Unsupported file type. Please upload a .txt, .md, or .docx file.')
      return
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setActionError('File is too large. Maximum allowed size is 2 MB.')
      return
    }

    setImporting(true)
    try {
      const doc = await api.importDocument(file)
      navigate(`/documents/${doc.id}`)
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Could not import file.')
      setImporting(false)
    }
  }

  async function handleSignOut() {
    setSigningOut(true)
    await logout()
    navigate('/login', { replace: true })
  }

  function openRenameModal(doc: DocumentSummary) {
    setRenameTarget(doc)
    setRenameValue(doc.title)
    setRenameError(null)
  }

  async function handleRenameSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!renameTarget) return

    setRenaming(true)
    setRenameError(null)
    try {
      const updated = await api.updateDocument(renameTarget.id, {
        title: renameValue,
        version: renameTarget.version,
      })
      const patchList = (list: DocumentSummary[]) =>
        list.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
      setOwned(patchList)
      setShared(patchList)
      setRenameTarget(null)
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setRenameError('This document changed elsewhere. Refreshing list…')
        await loadDocuments(false)
      } else {
        setRenameError(err instanceof Error ? err.message : 'Could not rename document.')
      }
    } finally {
      setRenaming(false)
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api.deleteDocument(deleteTarget.id)
      setOwned((prev) => prev.filter((item) => item.id !== deleteTarget.id))
      setDeleteTarget(null)
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete document.')
    } finally {
      setDeleting(false)
    }
  }

  const anyModalOpen = Boolean(shareTarget || renameTarget || deleteTarget)

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-6 py-4">
          <Link
            to="/"
            className="flex items-center gap-2.5 text-lg font-semibold text-slate-900 dark:text-slate-50"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-sm font-bold text-white">
              D
            </span>
            DocShare
          </Link>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <NotificationBell />
            <ThemeToggle />
            {user && (
              <div className="hidden text-right sm:block">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {user.name}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{user.email}</div>
              </div>
            )}
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">Documents</h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Supports .txt, .md and .docx up to 2 MB
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.docx"
              onChange={(event) => void handleFileSelected(event)}
              className="hidden"
              aria-label="Import document file"
            />
            <button
              type="button"
              disabled={importing || creating}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {importing ? 'Importing…' : 'Import'}
            </button>
            <button
              type="button"
              disabled={creating || importing}
              onClick={() => void handleCreate()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
            >
              {creating ? 'Creating…' : 'New'}
            </button>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="mt-5 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
          >
            <span>{actionError}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setActionError(null)}
              className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-red-600 hover:bg-red-100 cursor-pointer dark:text-red-300 dark:hover:bg-red-900/60"
            >
              ✕
            </button>
          </div>
        )}

        {loading ? (
          <div className="mt-8 space-y-8">
            {[0, 1].map((section) => (
              <div key={section}>
                <div className="h-5 w-36 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-3 space-y-2.5">
                  {[0, 1].map((row) => (
                    <div
                      key={row}
                      className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm dark:border-red-900 dark:bg-slate-900">
            <p className="text-sm font-medium text-red-700 dark:text-red-300">{error}</p>
            <button
              type="button"
              onClick={() => void loadDocuments(true)}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            <section>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                My documents
              </h2>
              {owned.length === 0 ? (
                <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No documents yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Create a blank document or import a .txt, .md, or .docx file to get started.
                  </p>
                  <button
                    type="button"
                    disabled={creating || importing}
                    onClick={() => void handleCreate()}
                    className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                  >
                    {creating ? 'Creating…' : 'New document'}
                  </button>
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {owned.map((doc, index) => (
                    <DocumentRow
                      key={doc.id}
                      doc={doc}
                      isSharedSection={false}
                      isFirst={index === 0}
                      isLast={index === owned.length - 1}
                      menuOpen={openMenuDocId === doc.id}
                      suppressPreview={anyModalOpen || openMenuDocId !== null}
                      onToggleMenu={() =>
                        setOpenMenuDocId((prev) => (prev === doc.id ? null : doc.id))
                      }
                      onCloseMenu={() => setOpenMenuDocId(null)}
                      onOpen={() => navigate(`/documents/${doc.id}`)}
                      onRename={() => openRenameModal(doc)}
                      onShare={() => setShareTarget(doc)}
                      onDelete={() => {
                        setDeleteError(null)
                        setDeleteTarget(doc)
                      }}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Shared with me
              </h2>
              {shared.length === 0 ? (
                <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Nothing shared with you yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Documents shared with {user?.email} will appear here.
                  </p>
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {shared.map((doc, index) => (
                    <DocumentRow
                      key={doc.id}
                      doc={doc}
                      isSharedSection={true}
                      isFirst={index === 0}
                      isLast={index === shared.length - 1}
                      menuOpen={openMenuDocId === doc.id}
                      suppressPreview={anyModalOpen || openMenuDocId !== null}
                      onToggleMenu={() =>
                        setOpenMenuDocId((prev) => (prev === doc.id ? null : doc.id))
                      }
                      onCloseMenu={() => setOpenMenuDocId(null)}
                      onOpen={() => navigate(`/documents/${doc.id}`)}
                      onRename={() => openRenameModal(doc)}
                      onShare={() => setShareTarget(doc)}
                      onDelete={() => {
                        setDeleteError(null)
                        setDeleteTarget(doc)
                      }}
                    />
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>

      {shareTarget && user && (
        <ShareDialog
          documentId={shareTarget.id}
          documentTitle={shareTarget.title}
          owner={{
            id: shareTarget.owner_id,
            name: shareTarget.owner_name,
            email: shareTarget.owner_email,
          }}
          currentUserId={user.id}
          onClose={() => setShareTarget(null)}
        />
      )}

      {renameTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-black/70"
          onClick={() => {
            if (!renaming) setRenameTarget(null)
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="rename-dialog-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Rename document
            </h2>
            <form onSubmit={(event) => void handleRenameSubmit(event)} className="mt-4">
              <label htmlFor="rename-doc-input" className="sr-only">
                Document title
              </label>
              <input
                ref={renameInputRef}
                id="rename-doc-input"
                type="text"
                maxLength={200}
                value={renameValue}
                disabled={renaming}
                onChange={(event) => setRenameValue(event.target.value)}
                placeholder="Untitled document"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {renameError && (
                <p role="alert" className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
                  {renameError}
                </p>
              )}
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={renaming}
                  onClick={() => setRenameTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renaming}
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {renaming ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="list-delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-black/70"
          onClick={() => {
            if (!deleting) setDeleteTarget(null)
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="list-delete-dialog-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-50"
            >
              Delete document?
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              &ldquo;{deleteTarget.title || 'Untitled document'}&rdquo; and all of its shares will
              be permanently deleted.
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
                onClick={() => setDeleteTarget(null)}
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
