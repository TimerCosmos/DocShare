import { useEffect, useRef, useState, type FormEvent } from 'react'
import { canComment } from '../lib/roles'
import type { CommentCreateInput, CommentKind, DocumentRole } from '../types/api'
import { primaryButton } from './buttonStyles'

export interface CommentTarget {
  /** The selected text, or the contents of the selected cell. */
  quote: string
  anchor: string | null
  /** How to describe the selection, such as a cell name. */
  label: string | null
}

const KIND_LABELS: Record<CommentKind, string> = {
  comment: 'Comment',
  suggestion: 'Suggest',
  note: 'Private note',
}

export const textArea =
  'w-full resize-y rounded-lg border border-sage-300 bg-white px-2.5 py-2 text-sm text-sage-900 placeholder:text-sage-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-sage-700 dark:bg-sage-900 dark:text-sage-100 dark:placeholder:text-sage-400'

interface CommentComposerProps {
  role: DocumentRole
  kind: CommentKind
  onKindChange: (kind: CommentKind) => void
  target: CommentTarget
  onSubmit: (input: CommentCreateInput) => Promise<boolean>
}

const label = 'mb-1 block text-xs font-medium text-sage-700 dark:text-sage-300'

export function CommentComposer({
  role,
  kind: requestedKind,
  onKindChange,
  target,
  onSubmit,
}: CommentComposerProps) {
  const kinds: CommentKind[] = canComment(role) ? ['comment', 'suggestion', 'note'] : ['note']
  const kind = kinds.includes(requestedKind) ? requestedKind : kinds[0]
  const [body, setBody] = useState('')
  // Belongs to one selection. Selecting something else starts over from the new text.
  const [replacement, setReplacement] = useState<{ quote: string; text: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const firstFieldRef = useRef<HTMLTextAreaElement | null>(null)

  const isSuggestion = kind === 'suggestion'
  const newText = replacement?.quote === target.quote ? replacement.text : target.quote
  const spansBlocks = isSuggestion && target.quote.includes('\n')
  const cannotSuggest = isSuggestion && (spansBlocks || target.quote === '')

  // For a suggestion the old text is selected, so typing replaces it.
  const hasTarget = target.quote !== ''
  useEffect(() => {
    setProblem(null)
    if (!hasTarget) return
    firstFieldRef.current?.focus()
    if (kind === 'suggestion') firstFieldRef.current?.select()
  }, [kind, hasTarget])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    if (isSuggestion && newText === target.quote) {
      setProblem('Edit the text in the first box. It is still the same as the original.')
      firstFieldRef.current?.focus()
      return
    }
    if (!isSuggestion && !body.trim()) {
      setProblem('Write something first.')
      firstFieldRef.current?.focus()
      return
    }
    setSending(true)
    setProblem(null)
    const sent = await onSubmit({
      kind,
      body,
      quote: target.quote,
      anchor: target.anchor,
      replacement: isSuggestion ? newText : null,
    })
    setSending(false)
    if (!sent) return
    setBody('')
    setReplacement(null)
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-2.5">
      {kinds.length > 1 && (
        <div
          role="group"
          aria-label="Type"
          className="flex rounded-lg bg-sage-200 p-0.5 dark:bg-sage-800"
        >
          {kinds.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => onKindChange(option)}
              className={`flex-1 rounded-md px-2 py-1 text-xs font-medium cursor-pointer ${
                kind === option
                  ? 'bg-white text-sage-900 dark:bg-sage-600 dark:text-white'
                  : 'text-sage-600 hover:text-sage-900 dark:text-sage-300 dark:hover:text-white'
              }`}
            >
              {KIND_LABELS[option]}
            </button>
          ))}
        </div>
      )}

      {cannotSuggest ? (
        <p className="text-sm text-sage-600 dark:text-sage-400">
          {spansBlocks
            ? 'A suggestion works within one paragraph. Select a shorter part.'
            : target.label
              ? 'This cell is empty. Pick a cell that has something to change.'
              : 'First select the text you want to change in the document.'}
        </p>
      ) : (
        <>
          <p className="text-xs text-sage-600 dark:text-sage-400">
            {target.quote || target.label ? (
              <>
                On {target.label && <strong className="font-semibold">{target.label} </strong>}
                {target.quote && `“${target.quote.slice(0, 120)}”`}
              </>
            ) : (
              'On the whole document. Select text to comment on a part.'
            )}
          </p>

          {isSuggestion && (
            <label className="block">
              <span className={label}>Change it to</span>
              <textarea
                ref={firstFieldRef}
                rows={2}
                maxLength={2000}
                value={newText}
                onChange={(event) =>
                  setReplacement({ quote: target.quote, text: event.target.value })
                }
                className={textArea}
              />
            </label>
          )}
          <label className="block">
            <span className={isSuggestion ? label : 'sr-only'}>
              {isSuggestion ? 'Reason (optional)' : KIND_LABELS[kind]}
            </span>
            <textarea
              ref={isSuggestion ? undefined : firstFieldRef}
              rows={isSuggestion ? 1 : 3}
              maxLength={2000}
              value={body}
              placeholder={
                isSuggestion
                  ? undefined
                  : kind === 'note'
                    ? 'Only you will see this'
                    : 'Write a comment'
              }
              onChange={(event) => setBody(event.target.value)}
              className={textArea}
            />
          </label>
          {problem && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {problem}
            </p>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={sending} className={primaryButton}>
              {sending
                ? 'Sending…'
                : isSuggestion
                  ? 'Send suggestion'
                  : kind === 'note'
                    ? 'Save note'
                    : 'Send'}
            </button>
          </div>
        </>
      )}
    </form>
  )
}
