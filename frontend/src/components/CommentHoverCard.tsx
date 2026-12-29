import type { CommentHover } from '../hooks/useCommentHover'
import type { Comment, CommentKind } from '../types/api'

const WIDTH = 304
const GAP = 8
const MAX_PER_KIND = 4

const SECTIONS: { kind: CommentKind; title: string; dot: string }[] = [
  { kind: 'comment', title: 'Comments', dot: 'bg-amber-500' },
  { kind: 'suggestion', title: 'Suggestions', dot: 'bg-brand-500' },
  { kind: 'note', title: 'Your private notes', dot: 'bg-sage-400' },
]

function Entry({ comment }: { comment: Comment }) {
  return (
    <li>
      {comment.kind !== 'note' && <span className="font-medium">{comment.author_name}: </span>}
      {comment.kind === 'suggestion' && (
        <>
          <del className="text-red-700 dark:text-red-300">{comment.quote || 'empty'}</del>
          {' → '}
          <ins className="font-medium text-brand-700 no-underline dark:text-brand-300">
            {comment.replacement || '(delete)'}
          </ins>{' '}
        </>
      )}
      {comment.body}
    </li>
  )
}

/** A read-only summary beside a commented place. Clicking the place opens the full thread. */
export function CommentHoverCard({ hover }: { hover: CommentHover | null }) {
  if (!hover) return null
  const { anchor, comments } = hover
  const isLow = anchor.bottom > window.innerHeight * 0.65
  const left = Math.max(GAP, Math.min(anchor.left, window.innerWidth - WIDTH - GAP))

  return (
    <div
      role="tooltip"
      style={{
        width: WIDTH,
        left,
        ...(isLow
          ? { bottom: window.innerHeight - anchor.top + GAP }
          : { top: anchor.bottom + GAP }),
      }}
      className="pointer-events-none fixed z-40 space-y-3 rounded-xl border border-sage-200 bg-white p-3.5 text-sm text-sage-800 shadow-xl print:hidden dark:border-sage-700 dark:bg-sage-900 dark:text-sage-200"
    >
      {SECTIONS.map(({ kind, title, dot }) => {
        const entries = comments.filter((comment) => comment.kind === kind)
        if (entries.length === 0) return null
        return (
          <section key={kind}>
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-sage-600 dark:text-sage-400">
              <span className={`h-2 w-2 rounded-full ${dot}`} />
              {title}
            </h3>
            <ul className="mt-1 space-y-1.5 break-words">
              {entries.slice(-MAX_PER_KIND).map((comment) => (
                <Entry key={comment.id} comment={comment} />
              ))}
            </ul>
            {entries.length > MAX_PER_KIND && (
              <p className="mt-1 text-xs text-sage-500 dark:text-sage-400">
                {entries.length - MAX_PER_KIND} older not shown
              </p>
            )}
          </section>
        )
      })}
    </div>
  )
}
