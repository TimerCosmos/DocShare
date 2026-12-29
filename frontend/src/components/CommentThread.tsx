import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { formatDateTime } from '../lib/formatDate'
import { canComment, canEdit } from '../lib/roles'
import type { Comment, CommentStatus, DocumentRole } from '../types/api'
import { textArea } from './CommentComposer'

interface CommentThreadProps {
  comment: Comment
  replies: Comment[]
  role: DocumentRole
  currentUserId: number
  isActive: boolean
  onSelect: () => void
  onReply: (body: string) => Promise<boolean>
  onStatus: (status: CommentStatus) => void
  onAccept: () => void
  onDelete: (id: string) => void
}

const STATUS_LABELS: Record<Exclude<CommentStatus, 'open'>, string> = {
  resolved: 'Resolved',
  accepted: 'Accepted',
  rejected: 'Rejected',
}

function ActionButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className="text-xs font-medium text-brand-700 hover:underline cursor-pointer dark:text-brand-300"
    >
      {children}
    </button>
  )
}

function Byline({ comment }: { comment: Comment }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2">
      <span className="font-medium text-sage-900 dark:text-sage-100">
        {comment.kind === 'note' ? 'Private note' : comment.author_name}
      </span>
      <span className="text-xs text-sage-500 dark:text-sage-400">
        {formatDateTime(comment.created_at)}
      </span>
    </p>
  )
}

export function CommentThread({
  comment,
  replies,
  role,
  currentUserId,
  isActive,
  onSelect,
  onReply,
  onStatus,
  onAccept,
  onDelete,
}: CommentThreadProps) {
  const [replyText, setReplyText] = useState('')
  const [isReplying, setIsReplying] = useState(false)
  const cardRef = useRef<HTMLLIElement | null>(null)

  useEffect(() => {
    if (isActive) cardRef.current?.scrollIntoView({ block: 'nearest' })
  }, [isActive])

  const isOpen = comment.status === 'open'
  const mayDelete = (item: Comment) => item.author_id === currentUserId || role === 'owner'

  async function handleReply(event: FormEvent) {
    event.preventDefault()
    if (!replyText.trim() || !(await onReply(replyText))) return
    setReplyText('')
    setIsReplying(false)
  }

  return (
    <li
      ref={cardRef}
      onClick={onSelect}
      className={`rounded-lg border bg-white p-3 text-sm cursor-pointer dark:bg-sage-900 ${
        isActive ? 'border-brand-500' : 'border-sage-200 dark:border-sage-700'
      }`}
    >
      <Byline comment={comment} />
      {comment.kind === 'suggestion' ? (
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sage-800 dark:text-sage-200">
          <del className="text-red-700 dark:text-red-300">{comment.quote}</del>{' '}
          <ins className="font-medium text-brand-700 no-underline dark:text-brand-300">
            {comment.replacement || '(delete)'}
          </ins>
        </p>
      ) : (
        comment.quote && (
          <p className="mt-1 line-clamp-2 text-xs text-sage-500 dark:text-sage-400">
            “{comment.quote}”
          </p>
        )
      )}
      {comment.body && (
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sage-800 dark:text-sage-200">
          {comment.body}
        </p>
      )}

      {replies.length > 0 && (
        <ul className="mt-2.5 space-y-2.5 border-t border-sage-200 pt-2.5 dark:border-sage-700">
          {replies.map((reply) => (
            <li key={reply.id}>
              <Byline comment={reply} />
              <p className="mt-0.5 whitespace-pre-wrap break-words text-sage-800 dark:text-sage-200">
                {reply.body}
              </p>
              {mayDelete(reply) && (
                <ActionButton onClick={() => onDelete(reply.id)}>Delete</ActionButton>
              )}
            </li>
          ))}
        </ul>
      )}

      {isReplying && (
        <form
          onSubmit={(event) => void handleReply(event)}
          onClick={(event) => event.stopPropagation()}
          className="mt-2.5"
        >
          <textarea
            aria-label="Reply"
            autoFocus
            rows={2}
            maxLength={2000}
            value={replyText}
            onChange={(event) => setReplyText(event.target.value)}
            className={textArea}
          />
          <button
            type="submit"
            className="text-xs font-medium text-brand-700 hover:underline cursor-pointer dark:text-brand-300"
          >
            Send reply
          </button>
        </form>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {!isOpen && comment.status !== 'open' && (
          <span className="text-xs text-sage-600 dark:text-sage-400">
            {STATUS_LABELS[comment.status]}
            {comment.kind !== 'note' && comment.closed_by_name && ` by ${comment.closed_by_name}`}
          </span>
        )}
        {isOpen && comment.kind === 'suggestion' && canEdit(role) && (
          <>
            <ActionButton onClick={onAccept}>Accept</ActionButton>
            <ActionButton onClick={() => onStatus('rejected')}>Reject</ActionButton>
          </>
        )}
        {isOpen && comment.kind !== 'note' && canComment(role) && !isReplying && (
          <ActionButton onClick={() => setIsReplying(true)}>Reply</ActionButton>
        )}
        {comment.kind !== 'suggestion' && (comment.kind === 'note' || canComment(role)) && (
          <ActionButton onClick={() => onStatus(isOpen ? 'resolved' : 'open')}>
            {isOpen ? (comment.kind === 'note' ? 'Done' : 'Resolve') : 'Reopen'}
          </ActionButton>
        )}
        {mayDelete(comment) && (
          <ActionButton onClick={() => onDelete(comment.id)}>Delete</ActionButton>
        )}
      </div>
    </li>
  )
}
