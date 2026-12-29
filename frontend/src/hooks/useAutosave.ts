import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api/client'
import type { DocumentKind, SheetData } from '../types/api'

const AUTOSAVE_DELAY_MS = 1000

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'

export interface Draft {
  title: string
  /** Document HTML or serialized sheet data. */
  content: string
}

interface AutosaveOptions {
  documentId: string
  kind: DocumentKind
  initialDraft: Draft
  initialVersion: number
  enabled: boolean
}

export interface Autosave {
  status: SaveStatus
  errorDetail: string | null
  /** Records an edit and saves it once typing pauses. */
  update: (change: Partial<Draft>) => void
  /** Replaces the clean baseline without counting it as an edit. */
  setBaseline: (change: Partial<Draft>) => void
  /** Continues from a version that someone else saved. Only for a draft without changes. */
  rebase: (version: number, saved: Draft) => void
  /** Saves now. Resolves to true once nothing is left to save. */
  flush: () => Promise<boolean>
  hasUnsavedChanges: () => boolean
  /** The version number the server last returned. */
  currentVersion: () => number
  /** Drops pending changes, for a deleted document or a confirmed exit. */
  discard: () => void
}

function isSameDraft(a: Draft, b: Draft): boolean {
  return a.title === b.title && a.content === b.content
}

/**
 * Saves a document one request at a time, always with the version number the server last returned.
 * Edits made during a save are sent straight after it. A 409 stops saving until the page reloads.
 */
export function useAutosave({
  documentId,
  kind,
  initialDraft,
  initialVersion,
  enabled,
}: AutosaveOptions): Autosave {
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [errorDetail, setErrorDetail] = useState<string | null>(null)

  const versionRef = useRef(initialVersion)
  const savedRef = useRef<Draft>(initialDraft)
  const draftRef = useRef<Draft>(initialDraft)
  const activeSaveRef = useRef<Promise<boolean> | null>(null)
  const stoppedRef = useRef(!enabled)
  const timerRef = useRef<number | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = null
  }, [])

  const hasUnsavedChanges = useCallback(
    () => activeSaveRef.current !== null || !isSameDraft(draftRef.current, savedRef.current),
    [],
  )

  const saveUntilClean = useCallback(async (): Promise<boolean> => {
    setErrorDetail(null)
    while (!stoppedRef.current && !isSameDraft(draftRef.current, savedRef.current)) {
      setStatus('saving')
      const draft = draftRef.current
      try {
        const saved = await api.updateDocument(documentId, {
          title: draft.title,
          ...(kind === 'sheet'
            ? { sheet_data: JSON.parse(draft.content) as SheetData }
            : { content_html: draft.content }),
          version: versionRef.current,
        })
        versionRef.current = saved.version
        savedRef.current = draft
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 409) {
          stoppedRef.current = true
          setStatus('conflict')
        } else {
          setStatus('error')
          setErrorDetail(err instanceof Error ? err.message : 'Unknown error')
        }
        return false
      }
    }
    const clean = isSameDraft(draftRef.current, savedRef.current)
    if (clean) setStatus('saved')
    return clean
  }, [documentId, kind])

  const flush = useCallback((): Promise<boolean> => {
    clearTimer()
    if (!activeSaveRef.current) {
      activeSaveRef.current = saveUntilClean().finally(() => {
        activeSaveRef.current = null
      })
    }
    return activeSaveRef.current
  }, [clearTimer, saveUntilClean])

  const update = useCallback(
    (change: Partial<Draft>) => {
      if (!enabled) return
      draftRef.current = { ...draftRef.current, ...change }
      if (stoppedRef.current) return
      if (!activeSaveRef.current) setStatus('dirty')
      clearTimer()
      timerRef.current = window.setTimeout(() => void flush(), AUTOSAVE_DELAY_MS)
    },
    [clearTimer, enabled, flush],
  )

  const setBaseline = useCallback((change: Partial<Draft>) => {
    savedRef.current = { ...savedRef.current, ...change }
    draftRef.current = { ...draftRef.current, ...change }
  }, [])

  const rebase = useCallback((version: number, saved: Draft) => {
    versionRef.current = version
    savedRef.current = saved
    draftRef.current = saved
  }, [])

  const currentVersion = useCallback(() => versionRef.current, [])

  const discard = useCallback(() => {
    clearTimer()
    stoppedRef.current = true
    draftRef.current = savedRef.current
  }, [clearTimer])

  // Start the save while the browser asks, so staying on the page keeps the version in step.
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges()) return
      void flush()
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [flush, hasUnsavedChanges])

  useEffect(() => clearTimer, [clearTimer])

  return {
    status,
    errorDetail,
    update,
    setBaseline,
    rebase,
    flush,
    hasUnsavedChanges,
    currentVersion,
    discard,
  }
}
