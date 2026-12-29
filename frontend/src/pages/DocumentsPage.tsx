import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { AppHeader } from '../components/AppHeader'
import { primaryButton, secondaryButton } from '../components/buttonStyles'
import { DeleteDocumentDialog } from '../components/DeleteDocumentDialog'
import { DocumentCard } from '../components/DocumentCard'
import { RenameDocumentDialog } from '../components/RenameDocumentDialog'
import { ShareDialog } from '../components/ShareDialog'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { DOCUMENT_TEMPLATES, type DocumentTemplate } from '../lib/templates'
import type { DocumentKind, DocumentListResponse, DocumentSummary } from '../types/api'

const MAX_IMPORT_BYTES = 2 * 1024 * 1024
const ALLOWED_IMPORT_EXTENSIONS = ['.txt', '.md', '.docx', '.csv']

type OpenDialog = { kind: 'rename' | 'share' | 'delete'; doc: DocumentSummary }

const NAV_ITEMS: { kind: DocumentKind | null; label: string; to: string }[] = [
  { kind: null, label: 'Home', to: '/' },
  { kind: 'document', label: 'Documents', to: '/?type=document' },
  { kind: 'sheet', label: 'Sheets', to: '/?type=sheet' },
]

const startTile =
  'flex min-h-20 flex-col justify-center rounded-xl border bg-white px-4 py-3 text-left cursor-pointer hover:border-brand-400 disabled:cursor-default disabled:opacity-60 dark:bg-sage-900 dark:hover:border-brand-500'

function matchesSearch(doc: DocumentSummary, search: string): boolean {
  const query = search.trim().toLowerCase()
  return !query || `${doc.title} ${doc.owner_name}`.toLowerCase().includes(query)
}

export function DocumentsPage() {
  const { user } = useAuth()
  const { latestEventId } = useNotifications()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedKind = searchParams.get('type')
  const activeKind: DocumentKind | null =
    requestedKind === 'document' || requestedKind === 'sheet' ? requestedKind : null
  const templates = DOCUMENT_TEMPLATES.filter(
    (template) => activeKind === null || template.kind === activeKind,
  )

  const [documents, setDocuments] = useState<DocumentListResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState<'create' | 'import' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const loadDocuments = useCallback(async () => {
    setLoadError(null)
    try {
      setDocuments(await api.listDocuments())
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load documents.')
    }
  }, [])

  // Also reloads when a live notification says that access has changed.
  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments, latestEventId])

  useEffect(() => {
    document.title = 'Home — DocShare'
  }, [])

  const closeDialog = useCallback(() => setDialog(null), [])

  async function openNewDocument(kind: 'create' | 'import', create: () => Promise<{ id: string }>) {
    setBusy(kind)
    setActionError(null)
    try {
      const created = await create()
      navigate(`/documents/${created.id}`)
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Could not create the document.')
      setBusy(null)
    }
  }

  function createFrom(template: DocumentTemplate) {
    void openNewDocument('create', () =>
      api.createDocument({
        kind: template.kind,
        title: template.title,
        content_html: template.contentHtml,
        sheet_data: template.sheetData,
      }),
    )
  }

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const name = file.name.toLowerCase()
    if (!ALLOWED_IMPORT_EXTENSIONS.some((extension) => name.endsWith(extension))) {
      setActionError('Unsupported file type. Please upload a .txt, .md, .docx, or .csv file.')
      return
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setActionError('File is too large. Maximum allowed size is 2 MB.')
      return
    }
    void openNewDocument('import', () => api.importDocument(file))
  }

  function renderSection(title: string, allDocs: DocumentSummary[], emptyText: string) {
    const docs = allDocs.filter((doc) => activeKind === null || doc.kind === activeKind)
    const visible = docs.filter((doc) => matchesSearch(doc, search))
    return (
      <section>
        <h2 className="text-base font-semibold text-sage-900 dark:text-sage-100">{title}</h2>
        {visible.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-sage-300 px-5 py-8 text-sm text-sage-600 dark:border-sage-700 dark:text-sage-400">
            {docs.length === 0 ? emptyText : `No matches for “${search.trim()}”.`}
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
            {visible.map((doc) => (
              <DocumentCard
                key={doc.id}
                doc={doc}
                onRename={() => setDialog({ kind: 'rename', doc })}
                onShare={() => setDialog({ kind: 'share', doc })}
                onDelete={() => setDialog({ kind: 'delete', doc })}
              />
            ))}
          </ul>
        )}
      </section>
    )
  }

  function countFiles(kind: DocumentKind): number | null {
    if (!documents) return null
    return [...documents.owned, ...documents.shared].filter((doc) => doc.kind === kind).length
  }

  const pageTitle = NAV_ITEMS.find((item) => item.kind === activeKind)?.label ?? 'Home'
  const fileWord = activeKind ?? 'file'

  return (
    <div className="flex min-h-dvh flex-col bg-sage-50 dark:bg-sage-950">
      <AppHeader>
        <input
          type="search"
          aria-label="Search documents"
          placeholder="Search by title or owner"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="mx-auto w-full max-w-2xl rounded-lg border border-sage-200 bg-sage-50 px-3.5 py-1.5 text-sm text-sage-900 placeholder:text-sage-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-sage-700 dark:bg-sage-950 dark:text-sage-100 dark:placeholder:text-sage-400"
        />
      </AppHeader>

      <div className="flex flex-1 flex-col lg:flex-row">
        <aside className="border-b border-sage-200 bg-sage-100 p-3 lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r lg:p-4 dark:border-sage-800 dark:bg-sage-900">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => createFrom(templates[0])}
            className={`${primaryButton} mb-3 w-full py-2 lg:mb-4`}
          >
            {busy === 'create' ? 'Creating…' : `New ${templates[0].kind}`}
          </button>
          <nav aria-label="File types" className="flex gap-1 overflow-x-auto lg:flex-col">
            {NAV_ITEMS.map(({ kind, label, to }) => (
              <Link
                key={label}
                to={to}
                aria-current={activeKind === kind ? 'page' : undefined}
                className={`flex shrink-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                  activeKind === kind
                    ? 'bg-brand-100 font-medium text-brand-900 dark:bg-brand-900 dark:text-brand-50'
                    : 'text-sage-700 hover:bg-sage-200 dark:text-sage-300 dark:hover:bg-sage-800'
                }`}
              >
                {label}
                {kind && <span className="text-xs tabular-nums">{countFiles(kind)}</span>}
              </Link>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-9 px-4 py-6 sm:px-6 lg:px-8">
          <h1 className="sr-only">{pageTitle}</h1>

          {actionError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="shrink-0 font-medium underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <section>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h2 className="text-base font-semibold text-sage-900 dark:text-sage-100">
                Start something
              </h2>
              <div className="flex items-center gap-3">
                <span className="text-xs text-sage-500 dark:text-sage-400">
                  Supports .txt, .md, .docx and .csv up to 2 MB
                </span>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => fileInputRef.current?.click()}
                  className={`${secondaryButton} shrink-0`}
                >
                  {busy === 'import' ? 'Importing…' : 'Import a file'}
                </button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-4">
              {templates.map((template) => (
                <button
                  key={template.name}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => createFrom(template)}
                  className={`${startTile} border-sage-200 dark:border-sage-800`}
                >
                  <span className="font-medium text-sage-900 dark:text-sage-100">
                    {template.name}
                  </span>
                  <span className="text-xs text-sage-500 dark:text-sage-400">
                    {template.description}
                  </span>
                </button>
              ))}
              <input
                ref={fileInputRef}
                type="file"
                accept={ALLOWED_IMPORT_EXTENSIONS.join(',')}
                onChange={handleFileSelected}
                className="hidden"
                aria-label="Import document file"
              />
            </div>
          </section>

          {loadError ? (
            <div role="alert" className="text-sm text-red-700 dark:text-red-300">
              <p>{loadError}</p>
              <button
                type="button"
                onClick={() => void loadDocuments()}
                className={`${secondaryButton} mt-3`}
              >
                Retry
              </button>
            </div>
          ) : !documents ? (
            <div
              role="status"
              aria-label="Loading documents"
              className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4"
            >
              {[0, 1, 2, 3].map((index) => (
                <div
                  key={index}
                  className="h-64 animate-pulse rounded-xl bg-sage-200 dark:bg-sage-900"
                />
              ))}
            </div>
          ) : (
            <>
              {renderSection(
                `My ${fileWord}s`,
                documents.owned,
                `You have no ${fileWord}s yet. Start with a blank one, a template or an imported file.`,
              )}
              {renderSection(
                'Shared with me',
                documents.shared,
                `Nothing here yet. Any ${fileWord} shared with ${user?.email} will appear here.`,
              )}
            </>
          )}
        </main>
      </div>

      {dialog?.kind === 'share' && user && (
        <ShareDialog
          documentId={dialog.doc.id}
          documentTitle={dialog.doc.title}
          owner={{
            id: dialog.doc.owner_id,
            name: dialog.doc.owner_name,
            email: dialog.doc.owner_email,
          }}
          currentUserId={user.id}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'rename' && (
        <RenameDocumentDialog
          doc={dialog.doc}
          onClose={closeDialog}
          onRenamed={() => {
            closeDialog()
            void loadDocuments()
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteDocumentDialog
          documentId={dialog.doc.id}
          documentTitle={dialog.doc.title}
          onClose={closeDialog}
          onDeleted={() => {
            closeDialog()
            void loadDocuments()
          }}
        />
      )}
    </div>
  )
}
