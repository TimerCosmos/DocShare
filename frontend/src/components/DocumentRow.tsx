import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { DocumentRole, DocumentSummary } from '../types/api'

const HOVER_DELAY_MS = 260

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

function hasVisibleContent(html: string): boolean {
  const textOnly = html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
  return textOnly.length > 0
}

interface DocumentRowProps {
  doc: DocumentSummary
  isSharedSection: boolean
  isFirst: boolean
  isLast: boolean
  menuOpen: boolean
  suppressPreview: boolean
  onToggleMenu: () => void
  onCloseMenu: () => void
  onOpen: () => void
  onRename: () => void
  onShare: () => void
  onDelete: () => void
}

interface PreviewCoords {
  top: number
  left: number
}

export function DocumentRow({
  doc,
  isSharedSection,
  isFirst,
  isLast,
  menuOpen,
  suppressPreview,
  onToggleMenu,
  onCloseMenu,
  onOpen,
  onRename,
  onShare,
  onDelete,
}: DocumentRowProps) {
  const role = doc.current_user_role
  const isOwner = role === 'owner'
  const canManageShares = role === 'owner' || role === 'manager'
  const canEdit = role !== 'viewer'

  const [previewCoords, setPreviewCoords] = useState<PreviewCoords | null>(null)
  const hoverTimerRef = useRef<number | null>(null)
  const rowRef = useRef<HTMLLIElement | null>(null)
  const menuContainerRef = useRef<HTMLDivElement | null>(null)

  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }

  // Hide hover preview whenever any menu or modal is open
  useEffect(() => {
    if (menuOpen || suppressPreview) {
      clearHoverTimer()
      setPreviewCoords(null)
    }
  }, [menuOpen, suppressPreview])

  // Close menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return
    const handleOutside = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        onCloseMenu()
      }
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMenu()
      }
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [menuOpen, onCloseMenu])

  useEffect(() => {
    return () => clearHoverTimer()
  }, [])

  function computePreviewPosition(): PreviewCoords | null {
    const rect = rowRef.current?.getBoundingClientRect()
    if (!rect) return null

    const cardWidth = 288 // w-72
    const cardHeight = 328 // ~h-80+
    const margin = 12
    const vw = window.innerWidth
    const vh = window.innerHeight

    // Prefer placing to the right of the row if viewport has room; otherwise place below/above
    let left: number
    let top: number
    if (vw - rect.right >= cardWidth + margin * 2) {
      left = rect.right + margin
      top = Math.min(Math.max(margin, rect.top - 16), Math.max(margin, vh - cardHeight - margin))
    } else {
      left = Math.min(Math.max(margin, rect.left + 20), Math.max(margin, vw - cardWidth - margin))
      if (vh - rect.bottom >= cardHeight + margin) {
        top = rect.bottom + 8
      } else {
        top = Math.max(margin, rect.top - cardHeight - 8)
      }
    }

    return { top, left }
  }

  function handleMouseEnter() {
    if (menuOpen || suppressPreview) return
    clearHoverTimer()
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null
      const coords = computePreviewPosition()
      if (coords) setPreviewCoords(coords)
    }, HOVER_DELAY_MS)
  }

  function handleMouseLeave() {
    clearHoverTimer()
    setPreviewCoords(null)
  }

  const roundedClass = `${isFirst ? 'rounded-t-xl' : ''} ${isLast ? 'rounded-b-xl' : ''}`
  const hasPreview = hasVisibleContent(doc.preview_html)

  return (
    <li
      ref={rowRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative flex items-center justify-between gap-3 px-5 py-4 transition hover:bg-slate-50 dark:hover:bg-slate-800/60 ${roundedClass}`}
    >
      <Link to={`/documents/${doc.id}`} className="min-w-0 flex-1 focus:outline-none">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium text-slate-900 dark:text-slate-100">
            {doc.title}
          </span>
          {isSharedSection && (
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${ROLE_BADGE_STYLES[role]}`}
            >
              {role}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {isSharedSection ? (
            <>
              Shared by{' '}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {doc.owner_name}
              </span>{' '}
              · Updated {formatUpdatedAt(doc.updated_at)}
            </>
          ) : (
            <>Updated {formatUpdatedAt(doc.updated_at)}</>
          )}
        </div>
      </Link>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          to={`/documents/${doc.id}`}
          className="hidden sm:inline-block rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
        >
          Open →
        </Link>

        <div ref={menuContainerRef} className="relative">
          <button
            type="button"
            aria-label={`Actions for ${doc.title}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="More actions"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              clearHoverTimer()
              setPreviewCoords(null)
              onToggleMenu()
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <circle cx="10" cy="4.25" r="1.5" />
              <circle cx="10" cy="10" r="1.5" />
              <circle cx="10" cy="15.75" r="1.5" />
            </svg>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label={`Document actions for ${doc.title}`}
              className="absolute right-0 top-full z-30 mt-1.5 w-44 rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCloseMenu()
                  onOpen()
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 cursor-pointer dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <svg className="h-4 w-4 text-slate-400" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 4.5h4.5V9M15 5l-6.5 6.5M8.5 5.5H5.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3" />
                </svg>
                Open
              </button>

              {canEdit && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu()
                    onRename()
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 cursor-pointer dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <svg className="h-4 w-4 text-slate-400" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m13.5 4.5 2 2-8.5 8.5-3 1 1-3 8.5-8.5Z" />
                  </svg>
                  Rename
                </button>
              )}

              {canManageShares && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu()
                    onShare()
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 cursor-pointer dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <svg className="h-4 w-4 text-slate-400" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                    <circle cx="14.5" cy="5.5" r="2" />
                    <circle cx="5.5" cy="10" r="2" />
                    <circle cx="14.5" cy="14.5" r="2" />
                    <path strokeLinecap="round" d="m7.3 9.1 5.4-2.7m-5.4 4.5 5.4 2.7" />
                  </svg>
                  Share
                </button>
              )}

              {isOwner && (
                <>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onCloseMenu()
                      onDelete()
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50 cursor-pointer dark:text-red-400 dark:hover:bg-red-950/60"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 6h11M8 6V4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V6m-6 0 .7 9.2a1 1 0 0 0 1 .8h4.6a1 1 0 0 0 1-.8L14 6" />
                    </svg>
                    Delete
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Miniature first-page hover preview */}
      {previewCoords && !menuOpen && !suppressPreview && (
        <div
          role="tooltip"
          aria-label={`Preview of ${doc.title}`}
          style={{ top: previewCoords.top, left: previewCoords.left }}
          className="pointer-events-none fixed z-40 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-800/70">
            <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
              {doc.title}
            </span>
            <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Page 1
            </span>
          </div>
          <div className="relative h-72 overflow-hidden bg-white p-4 dark:bg-slate-900">
            {hasPreview ? (
              <div
                className="doc-preview-page"
                dangerouslySetInnerHTML={{ __html: doc.preview_html }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-xs italic text-slate-400 dark:text-slate-500">
                Empty document
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-slate-900 dark:via-slate-900/80" />
          </div>
        </div>
      )}
    </li>
  )
}
