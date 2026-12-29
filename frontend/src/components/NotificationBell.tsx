import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useNotifications } from '../context/NotificationContext'
import type { NotificationItem } from '../types/api'

function formatRelativeTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (diffSec < 45) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

export function NotificationBell() {
  const { items, unreadCount, loading, markRead, markAllRead } = useNotifications()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  async function handleOpenItem(item: NotificationItem) {
    setOpen(false)
    if (!item.is_read) {
      await markRead(item.id)
    }
    if (item.document_id) {
      navigate(`/documents/${item.document_id}`)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
        }
        aria-expanded={open}
        title="Notifications"
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-sage-200 bg-white text-sage-700 transition hover:bg-sage-50 cursor-pointer dark:border-sage-700 dark:bg-sage-800 dark:text-sage-200 dark:hover:bg-sage-700"
      >
        <svg
          className="h-4 w-4"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 8a5 5 0 0 0-10 0c0 4.5-2 5.5-2 5.5h14s-2-1-2-5.5Z"
          />
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 16.5a1.5 1.5 0 0 0 3 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 mt-2 w-80 sm:w-96 overflow-hidden rounded-xl border border-sage-200 bg-white shadow-xl z-40 dark:border-sage-700 dark:bg-sage-900"
        >
          <div className="flex items-center justify-between border-b border-sage-200 px-4 py-3 dark:border-sage-800">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-sage-900 dark:text-sage-50">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="text-xs font-medium text-brand-600 hover:text-brand-700 cursor-pointer dark:text-brand-400 dark:hover:text-brand-300"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {loading && items.length === 0 ? (
              <div className="p-4 space-y-2.5">
                {[0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="h-12 animate-pulse rounded-lg bg-sage-100 dark:bg-sage-800"
                  />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-sage-700 dark:text-sage-300">
                  No notifications yet
                </p>
                <p className="mt-1 text-xs text-sage-500 dark:text-sage-400">
                  You&apos;ll see a live alert here whenever someone shares a document with you or comments on yours.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-sage-100 dark:divide-sage-800">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void handleOpenItem(item)}
                      className={`w-full px-4 py-3 text-left transition hover:bg-sage-50 cursor-pointer dark:hover:bg-sage-800/70 ${
                        !item.is_read ? 'bg-brand-50/50 dark:bg-brand-950/25' : ''
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            !item.is_read ? 'bg-brand-600 dark:bg-brand-400' : 'bg-transparent'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs leading-relaxed text-sage-800 dark:text-sage-200">
                            {item.message}
                          </p>
                          <div className="mt-1 flex items-center justify-between text-[11px] text-sage-500 dark:text-sage-400">
                            <span>{formatRelativeTime(item.created_at)}</span>
                            {item.document_id && (
                              <span className="font-medium text-brand-600 dark:text-brand-400">
                                Open →
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function NotificationToast() {
  const { toast, dismissToast, markRead } = useNotifications()
  const navigate = useNavigate()

  if (!toast) return null

  async function handleOpen() {
    if (!toast) return
    const docId = toast.document_id
    const notifId = toast.id
    dismissToast()
    await markRead(notifId)
    if (docId) {
      navigate(`/documents/${docId}`)
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-sage-200 bg-white p-4 shadow-xl dark:border-sage-700 dark:bg-sage-900"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-600 dark:bg-brand-950 dark:text-brand-400">
          <svg
            className="h-4 w-4"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 8a5 5 0 0 0-10 0c0 4.5-2 5.5-2 5.5h14s-2-1-2-5.5Z"
            />
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 16.5a1.5 1.5 0 0 0 3 0" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-sage-900 dark:text-sage-100">
            {toast.type === 'comment_added' ? 'New comment' : 'New share notification'}
          </div>
          <p className="mt-0.5 text-xs leading-relaxed text-sage-600 dark:text-sage-300">
            {toast.message}
          </p>
          {toast.document_id && (
            <button
              type="button"
              onClick={() => void handleOpen()}
              className="mt-2 text-xs font-semibold text-brand-600 hover:text-brand-700 cursor-pointer dark:text-brand-400 dark:hover:text-brand-300"
            >
              Open document →
            </button>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={dismissToast}
          className="rounded p-0.5 text-xs text-sage-400 hover:bg-sage-100 hover:text-sage-600 cursor-pointer dark:hover:bg-sage-800 dark:hover:text-sage-200"
        >
          ✕
        </button>
      </div>
    </div>
  )
}
