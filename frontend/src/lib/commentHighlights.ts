import { Extension, type Editor } from '@tiptap/react'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Comment } from '../types/api'

export interface TextRange {
  from: number
  to: number
}

interface HighlightUpdate {
  comments: Comment[]
  activeId: string | null
}

const highlightKey = new PluginKey<DecorationSet>('commentHighlights')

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

function buildDecorations(
  doc: ProseMirrorNode,
  previous: DecorationSet,
  { comments, activeId }: HighlightUpdate,
): DecorationSet {
  const decorations = comments.flatMap((comment) => {
    // A known highlight has followed the edits so far, so it beats searching again.
    const known = previous.find(undefined, undefined, (spec) => spec.commentId === comment.id)
    const range = known.length
      ? {
          from: Math.min(...known.map((item) => item.from)),
          to: Math.max(...known.map((item) => item.to)),
        }
      : findQuote(doc, comment.quote, comment.anchor)
    if (!range || range.from === range.to) return []
    return Decoration.inline(
      range.from,
      range.to,
      {
        class: `comment-highlight comment-${comment.kind}${
          comment.id === activeId ? ' is-active' : ''
        }`,
        'data-comment-id': comment.id,
      },
      { commentId: comment.id },
    )
  })
  return DecorationSet.create(doc, decorations)
}

export function showHighlights(editor: Editor, update: HighlightUpdate): void {
  editor.view.dispatch(
    editor.state.tr.setMeta(highlightKey, update).setMeta('addToHistory', false),
  )
}

export function highlightedRange(editor: Editor, commentId: string): TextRange | null {
  const found =
    highlightKey
      .getState(editor.state)
      ?.find(undefined, undefined, (spec) => spec.commentId === commentId) ?? []
  return found.length ? { from: found[0].from, to: found[0].to } : null
}

/** Marks commented text on screen only. The saved document does not contain the marks. */
export const CommentHighlights = Extension.create<{ onSelect: (commentId: string) => void }>({
  name: 'commentHighlights',
  addOptions() {
    return { onSelect: () => {} }
  },
  addProseMirrorPlugins() {
    const { onSelect } = this.options
    return [
      new Plugin<DecorationSet>({
        key: highlightKey,
        state: {
          init: () => DecorationSet.empty,
          apply(transaction, decorations) {
            const moved = decorations.map(transaction.mapping, transaction.doc)
            const update = transaction.getMeta(highlightKey) as HighlightUpdate | undefined
            return update ? buildDecorations(transaction.doc, moved, update) : moved
          },
        },
        props: {
          decorations: (state) => highlightKey.getState(state),
          handleClick(_view, _position, event) {
            const mark = (event.target as HTMLElement).closest<HTMLElement>('[data-comment-id]')
            if (mark?.dataset.commentId) onSelect(mark.dataset.commentId)
            return false
          },
        },
      }),
    ]
  },
})
