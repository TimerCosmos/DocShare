import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { api } from '../api/client'
import { emitLiveEvent, TAB_ID, type LiveEvent } from '../lib/liveEvents'
import { useAuth } from './AuthContext'
import type { NotificationItem } from '../types/api'

interface NotificationContextValue {
  items: NotificationItem[]
  unreadCount: number
  loading: boolean
  toast: NotificationItem | null
  latestEventId: string | null
  /** Changes whenever comments change on a document that the user can open. */
  latestCommentEvent: { documentId: string } | null
  dismissToast: () => void
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
  refresh: () => Promise<void>
}

const NotificationContext = createContext<NotificationContextValue | null>(null)

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [items, setItems] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState<NotificationItem | null>(null)
  const [latestEventId, setLatestEventId] = useState<string | null>(null)

  const [latestCommentEvent, setLatestCommentEvent] = useState<{ documentId: string } | null>(null)

  const toastTimerRef = useRef<number | null>(null)

  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
  }, [])

  const dismissToast = useCallback(() => {
    clearToastTimer()
    setToast(null)
  }, [clearToastTimer])

  const refresh = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const data = await api.listNotifications()
      setItems(data.items)
      setUnreadCount(data.unread_count)
    } catch {
      // Non-blocking: notification panel will recover on next refresh or event
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!user) {
      clearToastTimer()
      setItems([])
      setUnreadCount(0)
      setToast(null)
      setLatestEventId(null)
      return
    }

    void refresh()

    const source = new EventSource(`/api/notifications/stream?client_id=${TAB_ID}`, {
      withCredentials: true,
    })

    const handleNotificationEvent = (event: MessageEvent<string>) => {
      try {
        const incoming = JSON.parse(event.data) as NotificationItem
        setItems((prev) => {
          if (prev.some((existing) => existing.id === incoming.id)) {
            return prev
          }
          return [incoming, ...prev].slice(0, 30)
        })
        if (!incoming.is_read) {
          setUnreadCount((count) => count + 1)
        }
        setLatestEventId(incoming.id)
        setToast(incoming)
        clearToastTimer()
        toastTimerRef.current = window.setTimeout(() => {
          setToast(null)
          toastTimerRef.current = null
        }, 6000)
      } catch {
        // Ignore malformed payloads
      }
    }

    const handleCommentsEvent = (event: MessageEvent<string>) => {
      try {
        const { document_id } = JSON.parse(event.data) as { document_id: string }
        setLatestCommentEvent({ documentId: document_id })
      } catch {
        // Ignore malformed payloads
      }
    }

    source.addEventListener('notification', handleNotificationEvent as EventListener)
    source.addEventListener('comments_changed', handleCommentsEvent as EventListener)
    for (const type of ['connected', 'presence', 'document_saved']) {
      source.addEventListener(type, (event: MessageEvent<string>) => {
        emitLiveEvent({ ...JSON.parse(event.data), type } as LiveEvent)
      })
    }

    return () => {
      source.removeEventListener('notification', handleNotificationEvent as EventListener)
      source.close()
      clearToastTimer()
    }
  }, [user, refresh, clearToastTimer])

  const markRead = useCallback(async (id: string) => {
    let wasUnread = false
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          if (!item.is_read) wasUnread = true
          return { ...item, is_read: true }
        }
        return item
      }),
    )
    if (wasUnread) {
      setUnreadCount((count) => Math.max(0, count - 1))
    }
    try {
      await api.markNotificationRead(id)
    } catch {
      await refresh()
    }
  }, [refresh])

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((item) => ({ ...item, is_read: true })))
    setUnreadCount(0)
    try {
      await api.markAllNotificationsRead()
    } catch {
      await refresh()
    }
  }, [refresh])

  const value = useMemo<NotificationContextValue>(
    () => ({
      items,
      unreadCount,
      loading,
      toast,
      latestEventId,
      latestCommentEvent,
      dismissToast,
      markRead,
      markAllRead,
      refresh,
    }),
    [items, unreadCount, loading, toast, latestEventId, latestCommentEvent, dismissToast, markRead, markAllRead, refresh],
  )

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext)
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider')
  }
  return ctx
}
