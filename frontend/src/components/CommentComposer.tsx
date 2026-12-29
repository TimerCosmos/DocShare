import { useState, type FormEvent } from 'react'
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
  target: CommentTarget
  onSubmit: (input: CommentCreateInput) => Promise<boolean>
}

export function CommentComposer({ role, target, onSubmit }: CommentComposerProps) {
  const kinds: CommentKind[] = canComment(role) ? ['comment', 'suggestion', 'note'] : ['note']
  const [kind, setKind] = useState<CommentKind>(kinds[0])
  const [body, setBody] = useState('')
  // Belongs to one selection. Selecting something else starts over from the new text.
  const [replacement, setReplacement] = useState<{ quote: string; text: string } | null>(null)
  const [sending, setSending] = useState(false)

  const isSuggestion = kind === 'suggestion'
  const replacementText = replacement?.quote === target.quote ? replacement.text : target.quote
  const spansBlocks = isSuggestion && target.quote.includes('\n')
  const canSend = isSuggestion
    ? target.quote !== '' && !spansBlocks && replacementText !== target.quote
    : body.trim() !== ''

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!canSend || sending) return
    setSending(true)
    const sent = await onSubmit({
      kind,
      body,
      quote: target.quote,
      anchor: target.anchor,
      replacement: isSuggestion ? replacementText : null,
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
              onClick={() => setKind(option)}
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

      <p className="text-xs text-sage-600 dark:text-sage-400">
        {spansBlocks ? (
          'Suggestions work within one paragraph. Select a shorter part.'
        ) : target.quote || target.label ? (
          <>
            On {target.label && <strong className="font-semibold">{target.label} </strong>}
            {target.quote && <span className="line-clamp-2 inline">“{target.quote}”</span>}
          </>
        ) : isSuggestion ? (
          'Select the text you want to change.'
        ) : (
          'On the whole document. Select text to comment on a part.'
        )}
      </p>

      {isSuggestion && target.quote && !spansBlocks && (
        <textarea
          aria-label="Replace with"
          rows={2}
          maxLength={2000}
          value={replacementText}
          onChange={(event) => setReplacement({ quote: target.quote, text: event.target.value })}
          className={textArea}
        />
      )}
      <textarea
        aria-label={isSuggestion ? 'Reason' : KIND_LABELS[kind]}
        rows={isSuggestion ? 1 : 3}
        maxLength={2000}
        value={body}
        placeholder={
          isSuggestion
            ? 'Why? (optional)'
            : kind === 'note'
              ? 'Only you will see this'
              : 'Write a comment'
        }
        onChange={(event) => setBody(event.target.value)}
        className={textArea}
      />
      <div className="flex justify-end">
        <button type="submit" disabled={!canSend || sending} className={primaryButton}>
          {sending ? 'Sending…' : isSuggestion ? 'Suggest' : kind === 'note' ? 'Save note' : 'Send'}
        </button>
      </div>
    </form>
  )
}
