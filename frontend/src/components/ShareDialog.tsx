import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { DocumentShare, ShareRole, User } from '../types/api'

const MIN_SEARCH_CHARS = 2
const SEARCH_DEBOUNCE_MS = 300

const ROLE_OPTIONS: { value: ShareRole; label: string; hint: string }[] = [
  { value: 'viewer', label: 'Viewer', hint: 'Read-only' },
  { value: 'commenter', label: 'Commenter', hint: 'Can comment' },
  { value: 'editor', label: 'Editor', hint: 'Can edit' },
  { value: 'manager', label: 'Manager', hint: 'Can edit & share' },
]

interface ShareDialogProps {
  documentId: string
  documentTitle: string
  owner: { id: number; name: string; email: string }
  currentUserId: number
  onClose: () => void
}

export function ShareDialog({
  documentId,
  documentTitle,
  owner,
  currentUserId,
  onClose,
}: ShareDialogProps) {
  const [shares, setShares] = useState<DocumentShare[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ShareRole>('viewer')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [suggestions, setSuggestions] = useState<User[]>([])
  const [searching, setSearching] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null)
  const [removingUserId, setRemovingUserId] = useState<number | null>(null)
  const [memberError, setMemberError] = useState<string | null>(null)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const searchBoxRef = useRef<HTMLDivElement | null>(null)
  const suppressSearchRef = useRef(false)

  const loadShares = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const list = await api.listShares(documentId)
      setShares(list)
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load collaborators.')
    } finally {
      setLoading(false)
    }
  }, [documentId])

  useEffect(() => {
    void loadShares()
  }, [loadShares])

  useEffect(() => {
    inputRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (dropdownOpen) {
          setDropdownOpen(false)
          setActiveIndex(-1)
        } else {
          onClose()
        }
      }
    }
    const handleClickOutside = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setDropdownOpen(false)
        setActiveIndex(-1)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [dropdownOpen, onClose])

  // Debounced collaborator search after MIN_SEARCH_CHARS characters and a pause
  useEffect(() => {
    if (suppressSearchRef.current) {
      suppressSearchRef.current = false
      return
    }

    const query = email.trim()
    if (query.length < MIN_SEARCH_CHARS) {
      setSuggestions([])
      setSearching(false)
      setDropdownOpen(false)
      setActiveIndex(-1)
      return
    }

    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setSearching(true)
      setDropdownOpen(true)
      api
        .searchUsers(query, documentId, controller.signal)
        .then((results) => {
          setSuggestions(results)
          setActiveIndex(results.length > 0 ? 0 : -1)
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          setSuggestions([])
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearching(false)
          }
        })
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [email, documentId])

  function selectSuggestion(selected: User) {
    suppressSearchRef.current = true
    setEmail(selected.email)
    setSuggestions([])
    setDropdownOpen(false)
    setActiveIndex(-1)
    setFormError(null)
    inputRef.current?.focus()
  }

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!dropdownOpen || suggestions.length === 0) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1))
    } else if (event.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      event.preventDefault()
      selectSuggestion(suggestions[activeIndex])
    }
  }

  async function handleAddShare(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = email.trim()
    if (!trimmed) {
      setFormError('Please enter a name or email address.')
      return
    }

    setSubmitting(true)
    setFormError(null)
    setMemberError(null)
    setDropdownOpen(false)
    try {
      const created = await api.addShare(documentId, trimmed, role)
      setShares((prev) =>
        [...prev, created].sort(
          (a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email),
        ),
      )
      suppressSearchRef.current = true
      setEmail('')
      setSuggestions([])
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Could not share document.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRoleChange(userId: number, nextRole: ShareRole) {
    setUpdatingUserId(userId)
    setMemberError(null)
    try {
      const updated = await api.updateShareRole(documentId, userId, nextRole)
      setShares((prev) =>
        prev.map((share) => (share.user_id === userId ? updated : share)),
      )
    } catch (err: unknown) {
      setMemberError(err instanceof Error ? err.message : 'Could not update access level.')
    } finally {
      setUpdatingUserId(null)
    }
  }

  async function handleRemoveShare(userId: number) {
    setRemovingUserId(userId)
    setMemberError(null)
    try {
      await api.removeShare(documentId, userId)
      setShares((prev) => prev.filter((share) => share.user_id !== userId))
    } catch (err: unknown) {
      setMemberError(err instanceof Error ? err.message : 'Could not remove collaborator.')
    } finally {
      setRemovingUserId(null)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-sage-900/50 p-4 dark:bg-black/70"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-sage-200 bg-white p-6 shadow-xl dark:border-sage-700 dark:bg-sage-900"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="share-dialog-title"
              className="text-base font-semibold text-sage-900 dark:text-sage-50"
            >
              Share document
            </h2>
            <p className="mt-0.5 truncate text-xs text-sage-500 dark:text-sage-400">
              {documentTitle || 'Untitled document'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close share dialog"
            onClick={onClose}
            className="rounded-lg p-1 text-sage-400 hover:bg-sage-100 hover:text-sage-600 cursor-pointer dark:hover:bg-sage-800 dark:hover:text-sage-200"
          >
            ✕
          </button>
        </div>

        <form onSubmit={(event) => void handleAddShare(event)} className="mt-5" noValidate>
          <label
            htmlFor="share-email-input"
            className="block text-xs font-medium text-sage-700 dark:text-sage-300"
          >
            Add people by name or email
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <div ref={searchBoxRef} className="relative min-w-0 flex-1">
              <input
                ref={inputRef}
                id="share-email-input"
                name="collaborator-search"
                type="text"
                inputMode="email"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={dropdownOpen}
                aria-controls="collaborator-suggestions"
                value={email}
                disabled={submitting}
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (formError) setFormError(null)
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Type 2+ chars to search users…"
                className="w-full rounded-lg border border-sage-300 bg-white px-3 py-2 text-sm text-sage-900 placeholder:text-sage-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-sage-700 dark:bg-sage-800 dark:text-sage-100 dark:placeholder:text-sage-500"
              />

              {dropdownOpen && (
                <div
                  id="collaborator-suggestions"
                  role="listbox"
                  className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-sage-200 bg-white py-1 shadow-lg dark:border-sage-700 dark:bg-sage-800"
                >
                  {searching ? (
                    <div className="px-3 py-2.5 text-xs text-sage-500 dark:text-sage-400">
                      Searching users…
                    </div>
                  ) : suggestions.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-sage-500 dark:text-sage-400">
                      No matching users found.
                    </div>
                  ) : (
                    suggestions.map((candidate, index) => {
                      const isActive = index === activeIndex
                      return (
                        <button
                          key={candidate.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseDown={(event) => {
                            event.preventDefault()
                            selectSuggestion(candidate)
                          }}
                          onMouseEnter={() => setActiveIndex(index)}
                          className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition cursor-pointer ${
                            isActive
                              ? 'bg-brand-50 dark:bg-brand-950/60'
                              : 'hover:bg-sage-50 dark:hover:bg-sage-700/60'
                          }`}
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                            {candidate.name.charAt(0).toUpperCase()}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-sage-900 dark:text-sage-100">
                              {candidate.name}
                            </span>
                            <span className="block truncate text-xs text-sage-500 dark:text-sage-400">
                              {candidate.email}
                            </span>
                          </span>
                        </button>
                      )
                    })
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 gap-2">
              <select
                aria-label="Access level"
                value={role}
                disabled={submitting}
                onChange={(event) => setRole(event.target.value as ShareRole)}
                className="rounded-lg border border-sage-300 bg-white px-2.5 py-2 text-sm text-sage-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 cursor-pointer dark:border-sage-700 dark:bg-sage-800 dark:text-sage-100"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Sharing…' : 'Share'}
              </button>
            </div>
          </div>

          <p className="mt-1.5 text-[11px] text-sage-500 dark:text-sage-400">
            Viewer: read-only · Commenter: can comment and suggest · Editor: can edit · Manager: can edit &amp; manage shares (only Owner can delete)
          </p>

          {formError && (
            <p role="alert" className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
              {formError}
            </p>
          )}
        </form>

        <div className="mt-6">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-sage-500 dark:text-sage-400">
            People with access
          </h3>

          {memberError && (
            <p role="alert" className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
              {memberError}
            </p>
          )}

          {loading ? (
            <div className="mt-3 space-y-2">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-12 animate-pulse rounded-lg border border-sage-100 bg-sage-50 dark:border-sage-800 dark:bg-sage-800/60"
                />
              ))}
            </div>
          ) : loadError ? (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-center dark:border-red-900 dark:bg-red-950/60">
              <p className="text-xs text-red-700 dark:text-red-300">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadShares()}
                className="mt-2 rounded bg-white px-2.5 py-1 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-100 cursor-pointer dark:border-red-800 dark:bg-sage-900 dark:text-red-300 dark:hover:bg-red-950"
              >
                Retry
              </button>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-sage-100 rounded-lg border border-sage-200 dark:divide-sage-800 dark:border-sage-700">
              {/* Creator / Owner is always listed first and locked */}
              <li className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-sage-50/70 dark:bg-sage-800/40">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-sage-900 dark:text-sage-100">
                    {owner.name}
                    {owner.id === currentUserId && (
                      <span className="ml-1.5 text-xs font-normal text-sage-500 dark:text-sage-400">
                        (you)
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-sage-500 dark:text-sage-400">
                    {owner.email}
                  </div>
                </div>
                <span className="shrink-0 rounded-md bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-800 dark:bg-brand-950 dark:text-brand-200">
                  Owner
                </span>
              </li>

              {shares.length === 0 ? (
                <li className="px-4 py-4 text-center text-xs text-sage-500 dark:text-sage-400">
                  Not shared with anyone else yet.
                </li>
              ) : (
                shares.map((share) => {
                  const isSelf = share.user_id === currentUserId
                  const isUpdating = updatingUserId === share.user_id
                  const isRemoving = removingUserId === share.user_id
                  const busy = isUpdating || isRemoving
                  return (
                    <li
                      key={share.user_id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-sage-900 dark:text-sage-100">
                          {share.name}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-normal text-sage-500 dark:text-sage-400">
                              (you)
                            </span>
                          )}
                        </div>
                        <div className="truncate text-xs text-sage-500 dark:text-sage-400">
                          {share.email}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {isSelf ? (
                          <span className="rounded bg-sage-100 px-2.5 py-1 text-xs font-medium capitalize text-sage-600 dark:bg-sage-800 dark:text-sage-300">
                            {share.role}
                          </span>
                        ) : (
                          <>
                            <select
                              aria-label={`Role for ${share.name}`}
                              value={share.role}
                              disabled={busy}
                              onChange={(event) =>
                                void handleRoleChange(
                                  share.user_id,
                                  event.target.value as ShareRole,
                                )
                              }
                              className="rounded-md border border-sage-200 bg-white px-2 py-1 text-xs font-medium text-sage-700 focus:border-brand-500 focus:outline-none disabled:opacity-50 cursor-pointer dark:border-sage-700 dark:bg-sage-800 dark:text-sage-200"
                            >
                              {ROLE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveShare(share.user_id)}
                              className="rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 cursor-pointer dark:text-red-400 dark:hover:bg-red-950/60"
                            >
                              {isRemoving ? 'Removing…' : 'Remove'}
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  )
                })
              )}
            </ul>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-sage-300 bg-white px-4 py-2 text-sm font-medium text-sage-700 hover:bg-sage-50 cursor-pointer dark:border-sage-700 dark:bg-sage-800 dark:text-sage-200 dark:hover:bg-sage-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
