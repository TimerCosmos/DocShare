import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { NotificationBell } from '../components/NotificationBell'
import { ThemeToggle } from '../components/ThemeToggle'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import type { DocumentRole, DocumentSummary } from '../types/api'

const MAX_IMPORT_BYTES = 2 * 1024 * 1024
const ALLOWED_IMPORT_EXTENSIONS = ['.txt', '.md', '.docx']

const ROLE_BADGE_STYLES: Record<DocumentRole, string> = {
  owner: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200',
  manager: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200',
  editor: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  viewer: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
}

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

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
  const fileInputRef = useRef<HTMLInputElement | null>(null)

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
                <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {owned.map((doc) => (
                    <li key={doc.id}>
                      <Link
                        to={`/documents/${doc.id}`}
                        className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {doc.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Updated {formatUpdatedAt(doc.updated_at)}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400">
                          Open →
                        </span>
                      </Link>
                    </li>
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
                <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {shared.map((doc) => (
                    <li key={doc.id}>
                      <Link
                        to={`/documents/${doc.id}`}
                        className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {doc.title}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${ROLE_BADGE_STYLES[doc.current_user_role]}`}
                            >
                              {doc.current_user_role}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            Shared by{' '}
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {doc.owner_name}
                            </span>{' '}
                            · Updated {formatUpdatedAt(doc.updated_at)}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-400">
                          Open →
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  )
}
