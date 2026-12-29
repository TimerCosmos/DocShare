import type { Editor } from '@tiptap/react'
import type { ResolvedPos } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'

/** Positions of the line breaks (Shift+Enter) around a position in its paragraph. */
function lineBreaksAround($position: ResolvedPos): { before: number | null; after: number | null } {
  let before: number | null = null
  let after: number | null = null
  $position.parent.forEach((node, offset) => {
    if (node.type.name !== 'hardBreak') return
    if (offset < $position.parentOffset) before = $position.start() + offset
    else after ??= $position.start() + offset
  })
  return { before, after }
}

/** Where the line that holds this position ends: at a line break or at the paragraph's end. */
export function endOfLine($position: ResolvedPos): number {
  return lineBreaksAround($position).after ?? $position.end()
}

type ChainCommand = Parameters<ReturnType<Editor['chain']>['command']>[0]

/**
 * Turns the selected lines into paragraphs of their own. Headings and lists apply to whole
 * paragraphs, so without this they would also change the other lines of the same paragraph.
 */
export const separateSelectedLines: ChainCommand = ({ tr }) => {
  const { selection } = tr
  if (!(selection instanceof TextSelection)) return true
  const { $from, $to } = selection
  let { from, to } = selection
  const { after } = lineBreaksAround($to)
  const { before } = lineBreaksAround($from)

  if (after !== null) tr.delete(after, after + 1).split(after)
  if (before !== null) {
    tr.delete(before, before + 1).split(before)
    // One line break less, one paragraph end and one paragraph start more.
    from += 1
    to += 1
  }
  if (after !== null || before !== null) tr.setSelection(TextSelection.create(tr.doc, from, to))
  return true
}
