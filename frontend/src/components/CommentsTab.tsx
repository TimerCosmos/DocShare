import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import type { Comments } from '../hooks/useComments'
import type { SidePanelState } from '../hooks/useSidePanel'
import type { Comment, CommentCreateInput, DocumentRole } from '../types/api'
import { CommentComposer, type CommentTarget } from './CommentComposer'
import { CommentThread } from './CommentThread'

export interface Annotations {
  comments: Comments
  panel: SidePanelState
  target: CommentTarget
  /** Scrolls to the commented place. */
  reveal: (comment: Comment) => void
  /** Puts a suggestion into the content. Returns false if the original text is gone. */
  apply: (comment: Comment) => boolean
}

interface CommentsTabProps {
  role: DocumentRole
  annotations: Annotations
  /** Saves the content. A suggestion counts as accepted only once its change is saved. */
  onSave: () => Promise<boolean>
}

export function CommentsTab({ role, annotations, onSave }: CommentsTabProps) {
  const { user } = useAuth()
  const { comments, panel, target, reveal, apply } = annotations
  const [showClosed, setShowClosed] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)

  const threads = comments.items.filter((item) => item.parent_id === null)
  const closedCount = threads.filter((item) => item.status !== 'open').length
  const visible = threads.filter((item) => showClosed || item.status === 'open').reverse()

  async function send(input: CommentCreateInput) {
    const sent = await comments.add(input)
    if (sent) panel.close()
    return sent
  }

  async function accept(comment: Comment) {
    setApplyError(null)
    if (!apply(comment)) {
      setApplyError('The original text has changed, so this suggestion no longer fits.')
      return
    }
    if (await onSave()) await comments.setStatus(comment.id, 'accepted')
    else setApplyError('The change could not be saved, so the suggestion is still open.')
  }

  const error = applyError ?? comments.error

  return (
    <div className="space-y-4">
      <CommentComposer
        role={role}
        kind={panel.kind}
        onKindChange={panel.setKind}
        target={target}
        onSubmit={send}
      />
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {!comments.loading && threads.length === 0 && (
        <p className="text-sm text-sage-500 dark:text-sage-400">No comments yet.</p>
      )}
      {user && (
        <ul className="space-y-2.5">
          {visible.map((comment) => (
            <CommentThread
              key={comment.id}
              comment={comment}
              replies={comments.items.filter((item) => item.parent_id === comment.id)}
              role={role}
              currentUserId={user.id}
              isActive={comments.activeId === comment.id}
              onSelect={() => {
                comments.setActiveId(comment.id)
                reveal(comment)
              }}
              onReply={(body) => comments.add({ kind: 'comment', body, parent_id: comment.id })}
              onStatus={(status) => void comments.setStatus(comment.id, status)}
              onAccept={() => void accept(comment)}
              onDelete={(id) => void comments.remove(id)}
            />
          ))}
        </ul>
      )}
      {closedCount > 0 && (
        <button
          type="button"
          onClick={() => setShowClosed((prev) => !prev)}
          className="text-sm text-sage-600 underline cursor-pointer dark:text-sage-400"
        >
          {showClosed ? 'Hide closed' : `Show ${closedCount} closed`}
        </button>
      )}
    </div>
  )
}
