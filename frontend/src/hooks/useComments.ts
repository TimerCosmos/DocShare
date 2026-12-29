import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'
import { useNotifications } from '../context/NotificationContext'
import type { Comment, CommentCreateInput, CommentStatus } from '../types/api'

export interface Comments {
  items: Comment[]
  /** Threads that still need attention. Their authors are shown beside the text. */
  open: Comment[]
  loading: boolean
  error: string | null
  activeId: string | null
  setActiveId: (id: string | null) => void
  /** These resolve to false, with the reason in `error`, when the server refuses. */
  add: (input: CommentCreateInput) => Promise<boolean>
  setStatus: (id: string, status: CommentStatus) => Promise<boolean>
  remove: (id: string) => Promise<boolean>
}

export function useComments(documentId: string): Comments {
  const { latestCommentEvent } = useNotifications()
  const [items, setItems] = useState<Comment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const latest = await api.listComments(documentId)
      // Keep the old list when nothing changed, so the text is not marked up again.
      setItems((current) => (JSON.stringify(current) === JSON.stringify(latest) ? current : latest))
      setError(null)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load comments.')
    } finally {
      setLoading(false)
    }
  }, [documentId])

  // Loads at first, and when the user comes back to the tab.
  useEffect(() => {
    void load()
    const handleFocus = () => void load()
    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [load])

  useEffect(() => {
    if (latestCommentEvent?.documentId === documentId) void load()
  }, [documentId, latestCommentEvent, load])

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      try {
        await action()
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Something went wrong.')
        return false
      }
      await load()
      return true
    },
    [load],
  )

  const add = useCallback(
    (input: CommentCreateInput) => run(() => api.addComment(documentId, input)),
    [documentId, run],
  )
  const setStatus = useCallback(
    (id: string, status: CommentStatus) => run(() => api.setCommentStatus(documentId, id, status)),
    [documentId, run],
  )
  const remove = useCallback(
    (id: string) => run(() => api.deleteComment(documentId, id)),
    [documentId, run],
  )

  const open = useMemo(
    () => items.filter((item) => item.parent_id === null && item.status === 'open'),
    [items],
  )

  return { items, open, loading, error, activeId, setActiveId, add, setStatus, remove }
}
