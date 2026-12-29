import { Extension, type Editor } from '@tiptap/react'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Comment } from '../types/api'
import { endOfLine } from './lines'
import { REMOTE_CHANGE } from './peerCarets'

export interface TextRange {
  from: number
  to: number
}

interface MarkUpdate {
  comments: Comment[]
  /** Text to highlight for now: the open comment, or the selection being commented on. */
  focus: { commentId: string } | TextRange | null
}

interface MarkState {
  /** Where each comment is. Moves along with edits, and is not drawn itself. */
  tracked: DecorationSet
  drawn: DecorationSet
  update: MarkUpdate
}

const markKey = new PluginKey<MarkState>('commentMarks')
const MAX_AVATARS = 3

/** The text of a range, with line breaks between blocks. Quotes are stored in this form. */
export function textInRange(doc: ProseMirrorNode, { from, to }: TextRange): string {
  return doc.textBetween(from, to, '\n', '\n')
}

/** Finds quoted text in the document, choosing the match nearest to where it was selected. */
export function findQuote(
  doc: ProseMirrorNode,
  quote: string,
  anchor: string | null,
): TextRange | null {
  if (!quote) return null
  let text = ''
  // positions[i] is the document position of character i.
  const positions: number[] = []
  let isFirstBlock = true
  doc.descendants((node, position) => {
    if (node.isTextblock) {
      if (!isFirstBlock) {
        text += '\n'
        positions.push(position)
      }
      isFirstBlock = false
    } else if (node.isText) {
      const content = node.text ?? ''
      for (let index = 0; index < content.length; index += 1) positions.push(position + index)
      text += content
    } else if (node.isLeaf && node.isInline) {
      text += '\n'
      positions.push(position)
    }
    return true
  })

  const target = Number(anchor ?? 0)
  let best: TextRange | null = null
  for (let start = text.indexOf(quote); start !== -1; start = text.indexOf(quote, start + 1)) {
    const range = { from: positions[start], to: positions[start + quote.length - 1] + 1 }
    if (!best || Math.abs(range.from - target) < Math.abs(best.from - target)) best = range
  }
  return best
}

function rangeOf(tracked: DecorationSet, commentId: string): TextRange | null {
  const found = tracked.find(undefined, undefined, (spec) => spec.commentId === commentId)
  if (found.length === 0) return null
  return {
    from: Math.min(...found.map((item) => item.from)),
    to: Math.max(...found.map((item) => item.to)),
  }
}

function track(doc: ProseMirrorNode, tracked: DecorationSet, comments: Comment[]): DecorationSet {
  const ranges = comments.flatMap((comment) => {
    // A known place has followed the edits so far, so it beats searching again.
    const range = rangeOf(tracked, comment.id) ?? findQuote(doc, comment.quote, comment.anchor)
    return range && range.from < range.to
      ? Decoration.inline(range.from, range.to, {}, { commentId: comment.id })
      : []
  })
  return DecorationSet.create(doc, ranges)
}

function avatarGroup(comments: Comment[], onSelect: (commentId: string) => void): HTMLElement {
  const group = document.createElement('span')
  group.className = 'comment-avatars'
  group.dataset.commentIds = comments.map((comment) => comment.id).join()
  const byAuthor = new Map(comments.map((comment) => [comment.author_id, comment]))
  for (const comment of [...byAuthor.values()].slice(0, MAX_AVATARS)) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `comment-avatar${comment.kind === 'note' ? ' is-note' : ''}`
    button.textContent = comment.author_name.charAt(0).toUpperCase()
    button.setAttribute(
      'aria-label',
      comment.kind === 'note' ? 'Your private note' : `Open the comment by ${comment.author_name}`,
    )
    // Keep the caret where it is.
    button.addEventListener('mousedown', (event) => event.preventDefault())
    button.addEventListener('click', () => onSelect(comment.id))
    group.append(button)
  }
  return group
}

/** Draws the authors at the end of each commented line, and at most one highlight. */
function draw(
  doc: ProseMirrorNode,
  tracked: DecorationSet,
  { comments, focus }: MarkUpdate,
  onSelect: (commentId: string) => void,
): DecorationSet {
  const byLine = new Map<number, Comment[]>()
  for (const comment of comments) {
    const range = rangeOf(tracked, comment.id)
    if (!range) continue
    const end = endOfLine(doc.resolve(range.to))
    byLine.set(end, [...(byLine.get(end) ?? []), comment])
  }
  const decorations = [...byLine].map(([end, group]) =>
    Decoration.widget(end, () => avatarGroup(group, onSelect), {
      side: 1,
      // The same key keeps the same element while the user types.
      key: group.map((comment) => comment.id).join(),
      stopEvent: () => true,
    }),
  )
  const focused = focus && ('commentId' in focus ? rangeOf(tracked, focus.commentId) : focus)
  if (focused && focused.from < focused.to && focused.to <= doc.content.size) {
    decorations.push(Decoration.inline(focused.from, focused.to, { class: 'comment-highlight' }))
  }
  return DecorationSet.create(doc, decorations)
}

export function updateMarks(editor: Editor, update: MarkUpdate): void {
  editor.view.dispatch(editor.state.tr.setMeta(markKey, update).setMeta('addToHistory', false))
}

export function commentRange(editor: Editor, commentId: string): TextRange | null {
  const state = markKey.getState(editor.state)
  return state ? rangeOf(state.tracked, commentId) : null
}

/** Shows who commented where, on screen only. The saved document does not contain the marks. */
export const CommentMarks = Extension.create<{ onSelect: (commentId: string) => void }>({
  name: 'commentMarks',
  addOptions() {
    return { onSelect: () => {} }
  },
  addProseMirrorPlugins() {
    const { onSelect } = this.options
    return [
      new Plugin<MarkState>({
        key: markKey,
        state: {
          init: () => ({
            tracked: DecorationSet.empty,
            drawn: DecorationSet.empty,
            update: { comments: [], focus: null },
          }),
          apply(transaction, state) {
            const update = transaction.getMeta(markKey) as MarkUpdate | undefined
            if (!update && !transaction.docChanged) return state
            const { doc, mapping } = transaction
            const moved = state.tracked.map(mapping, doc)
            const next = update ?? state.update
            // Someone else's change can replace the text around a comment, so look for it again.
            const mustFind = update || transaction.getMeta(REMOTE_CHANGE)
            const tracked = mustFind ? track(doc, moved, next.comments) : moved
            return { tracked, drawn: draw(doc, tracked, next, onSelect), update: next }
          },
        },
        props: { decorations: (state) => markKey.getState(state)?.drawn },
      }),
    ]
  },
})
