import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { onLiveEvent, TAB_ID, type PersonHere } from '../lib/liveEvents'
import type { DocumentDetail } from '../types/api'
import type { Autosave } from './useAutosave'

const REPORT_DELAY_MS = 400

/** One request at a time, so leaving and opening are handled in the order they happened. */
let lastRequest: Promise<unknown> = Promise.resolve()

function inOrder<T>(send: () => Promise<T>): Promise<T | null> {
  const result = lastRequest.then(send).catch(() => null)
  lastRequest = result
  return result
}

export interface LiveDocument {
  /** Other people who have this file open. */
  people: PersonHere[]
  title: string
  /** Tells the others where this user is working. */
  reportPosition: (position: string) => void
}

/**
 * Shows who else is here, and brings in what they save. Newer content is only applied while this
 * user has nothing unsaved. Otherwise their next save reports a conflict, as it always did.
 */
export function useLiveDocument(
  doc: DocumentDetail,
  autosave: Autosave,
  /** Shows the newer content and returns it in the form that autosave compares. */
  applyContent: (latest: DocumentDetail) => string,
): LiveDocument {
  const { user } = useAuth()
  const userId = user?.id
  const [people, setPeople] = useState<PersonHere[]>([])
  const [title, setTitle] = useState(doc.title)

  const newestVersionRef = useRef(doc.version)
  const isSyncingRef = useRef(false)
  const positionRef = useRef<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const latestRef = useRef({ autosave, applyContent })
  useEffect(() => {
    latestRef.current = { autosave, applyContent }
  })

  const sync = useCallback(async () => {
    const canApply = () => {
      const { autosave: current } = latestRef.current
      return (
        newestVersionRef.current > current.currentVersion() &&
        current.status !== 'conflict' &&
        !current.hasUnsavedChanges()
      )
    }
    if (isSyncingRef.current) return
    isSyncingRef.current = true
    try {
      while (canApply()) {
        const latest = await api.getDocument(doc.id)
        // The user may have typed while this was loading.
        if (!canApply() || latest.version <= latestRef.current.autosave.currentVersion()) break
        const content = latestRef.current.applyContent(latest)
        latestRef.current.autosave.rebase(latest.version, { title: latest.title, content })
        setTitle(latest.title)
      }
    } catch {
      // The next save or reconnect tries again.
    } finally {
      isSyncingRef.current = false
    }
  }, [doc.id])

  const noticeVersion = useCallback(
    (version: number) => {
      newestVersionRef.current = Math.max(newestVersionRef.current, version)
      void sync()
    },
    [sync],
  )

  const report = useCallback(async () => {
    timerRef.current = null
    const result = await inOrder(() => api.reportPresence(doc.id, TAB_ID, positionRef.current))
    if (result) noticeVersion(result.version)
  }, [doc.id, noticeVersion])

  const reportPosition = useCallback(
    (position: string) => {
      if (position === positionRef.current) return
      positionRef.current = position
      timerRef.current ??= window.setTimeout(() => void report(), REPORT_DELAY_MS)
    },
    [report],
  )

  useEffect(() => {
    const stopListening = onLiveEvent((event) => {
      if (event.type === 'connected') {
        void report()
      } else if (event.document_id !== doc.id) {
        return
      } else if (event.type === 'document_saved') {
        noticeVersion(event.version)
      } else {
        // The last entry is the tab that someone used most recently.
        const byUser = new Map(event.people.map((person) => [person.user_id, person]))
        if (userId !== undefined) byUser.delete(userId)
        const others = [...byUser.values()].sort((a, b) => a.user_id - b.user_id)
        // Keep the old list when nothing changed, so the editor is not redrawn.
        setPeople((current) =>
          JSON.stringify(current) === JSON.stringify(others) ? current : others,
        )
      }
    })
    void report()
    return () => {
      stopListening()
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = null
      void inOrder(() => api.leaveDocument(doc.id, TAB_ID))
    }
  }, [doc.id, userId, noticeVersion, report])

  const isShared = people.length > 0
  const { setShared } = autosave
  useEffect(() => setShared(isShared), [isShared, setShared])

  // A save that arrived while this user was typing can be brought in once they are done.
  useEffect(() => {
    if (autosave.status !== 'saved') return
    const timer = window.setTimeout(() => void sync(), 0)
    return () => window.clearTimeout(timer)
  }, [autosave.status, sync])

  return { people, title, reportPosition }
}
