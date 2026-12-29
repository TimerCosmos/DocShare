import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, ApiError } from '../api/client'
import { SheetEditor } from '../components/SheetEditor'
import { TextEditor } from '../components/TextEditor'
import type { DocumentDetail } from '../types/api'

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

  const Editor = doc.kind === 'sheet' ? SheetEditor : TextEditor
  return (
    <Editor
      key={`${doc.id}:${reloadEpoch}`}
      doc={doc}
      onReloadRequested={handleReload}
    />
  )
}
