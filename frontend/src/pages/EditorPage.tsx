import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import { AppHeader } from '../components/AppHeader'
import { primaryButton, secondaryButton } from '../components/buttonStyles'
import { DeleteDocumentDialog } from '../components/DeleteDocumentDialog'
import { DocumentDetails } from '../components/DocumentDetails'
import { DocumentOutline } from '../components/DocumentOutline'
import { EditorToolbar } from '../components/EditorToolbar'
import { ExportMenu } from '../components/ExportMenu'
import { SaveStatusIndicator } from '../components/SaveStatusIndicator'
import { ShareDialog } from '../components/ShareDialog'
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

  return (
    <div className="flex h-dvh flex-col bg-sage-100 print:block print:h-auto print:bg-white dark:bg-sage-950">
      <AppHeader
        compact
        actions={
          <>
            <ExportMenu editor={editor} title={title} />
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
          ← Documents
        </Link>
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
            className="w-full max-w-xl rounded-md border border-brand-500 bg-white px-2 py-1 text-base font-semibold text-sage-900 focus:outline-none focus:ring-2 focus:ring-brand-500/30 dark:bg-sage-800 dark:text-sage-50"
          />
        ) : canEdit ? (
          <button
            type="button"
            onClick={() => setIsEditingTitle(true)}
            title="Click to rename"
            className="min-w-0 truncate rounded-md px-2 py-1 text-left text-base font-semibold text-sage-900 hover:bg-sage-100 cursor-text dark:text-sage-50 dark:hover:bg-sage-800"
          >
            {title || 'Untitled document'}
          </button>
        ) : (
          <span className="min-w-0 truncate px-2 py-1 text-base font-semibold text-sage-900 dark:text-sage-50">
            {title}
          </span>
        )}
        {canEdit && (
          <SaveStatusIndicator
            status={saveStatus}
            errorDetail={saveErrorDetail}
            onRetry={() => void autosave.flush()}
          />
        )}
        {!isOwner && (
          <span className="hidden shrink-0 text-xs text-sage-500 md:inline dark:text-sage-400">
            Shared by {initialDoc.owner_name}
          </span>
        )}
      </AppHeader>

      {saveStatus === 'conflict' && (
        <div
          role="alert"
          className="shrink-0 border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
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

      {canEdit ? (
        <EditorToolbar editor={editor} />
      ) : (
        <p className="shrink-0 border-b border-sage-200 bg-sage-50 px-4 py-2 text-center text-sm text-sage-600 print:hidden dark:border-sage-800 dark:bg-sage-900 dark:text-sage-400">
          View only. Ask {initialDoc.owner_name} if you need to edit this document.
        </p>
      )}

      <div className="flex min-h-0 flex-1 print:block">
        <aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-sage-200 p-4 lg:block print:hidden dark:border-sage-800">
          <DocumentOutline editor={editor} />
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto px-3 py-6 sm:px-6 print:overflow-visible print:p-0">
          <div
            className={`doc-editor mx-auto min-h-full w-full max-w-[54rem] rounded-sm border border-sage-200 bg-white px-6 py-10 sm:px-16 sm:py-14 print:max-w-none print:border-0 print:p-0 dark:border-sage-800 dark:bg-sage-900 dark:print:bg-white ${
              canEdit ? 'cursor-text' : 'cursor-default'
            }`}
          >
            <EditorContent editor={editor} />
          </div>
        </main>

        <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-sage-200 p-5 xl:block print:hidden dark:border-sage-800">
          <DocumentDetails editor={editor} doc={initialDoc} />
        </aside>
      </div>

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
        <DeleteDocumentDialog
          documentId={docId}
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
      <div className="min-h-screen bg-sage-100 dark:bg-sage-950">
        <div className="border-b border-sage-200 bg-white px-6 py-4 dark:border-sage-800 dark:bg-sage-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="h-5 w-24 animate-pulse rounded bg-sage-200 dark:bg-sage-800" />
              <div className="h-6 w-52 animate-pulse rounded bg-sage-200 dark:bg-sage-800" />
            </div>
            <div className="h-8 w-32 animate-pulse rounded-lg bg-sage-200 dark:bg-sage-800" />
          </div>
        </div>
        <div className="mx-auto mt-8 max-w-[816px] px-4">
          <div className="min-h-[640px] animate-pulse rounded-sm border border-sage-200 bg-white p-12 shadow-sm dark:border-sage-800 dark:bg-sage-900">
            <div className="h-7 w-2/3 rounded bg-sage-200 dark:bg-sage-800" />
            <div className="mt-6 space-y-3">
              <div className="h-4 w-full rounded bg-sage-100 dark:bg-sage-800/60" />
              <div className="h-4 w-5/6 rounded bg-sage-100 dark:bg-sage-800/60" />
              <div className="h-4 w-4/6 rounded bg-sage-100 dark:bg-sage-800/60" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loadError || !doc) {
    return (
      <main className="min-h-screen bg-sage-50 flex items-center justify-center p-6 dark:bg-sage-950">
        <div className="w-full max-w-md rounded-xl border border-sage-200 bg-white p-6 text-center shadow-sm dark:border-sage-800 dark:bg-sage-900">
          <h1 className="text-lg font-semibold text-sage-900 dark:text-sage-50">
            {loadError?.status === 404 ? 'Document not found' : 'Unable to open document'}
          </h1>
          <p className="mt-2 text-sm text-sage-600 dark:text-sage-400">
            {loadError?.message ?? 'Something went wrong.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <Link
              to="/"
              className="rounded-lg border border-sage-300 bg-white px-4 py-2 text-sm font-medium text-sage-700 hover:bg-sage-50 dark:border-sage-700 dark:bg-sage-800 dark:text-sage-200 dark:hover:bg-sage-700"
            >
              Back to documents
            </Link>
            {loadError?.status !== 404 && (
              <button
                type="button"
                onClick={() => void loadDocument()}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 cursor-pointer"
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
