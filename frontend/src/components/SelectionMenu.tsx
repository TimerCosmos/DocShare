import type { Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { canComment } from '../lib/roles'
import type { CommentKind, DocumentRole } from '../types/api'

interface SelectionMenuProps {
  editor: Editor
  role: DocumentRole
  onPick: (kind: CommentKind) => void
}

const OPTIONS: { kind: CommentKind; label: string }[] = [
  { kind: 'comment', label: 'Comment' },
  { kind: 'suggestion', label: 'Suggest' },
  { kind: 'note', label: 'Private note' },
]

/** Appears above selected text, so that commenting does not need the side panel open first. */
export function SelectionMenu({ editor, role, onPick }: SelectionMenuProps) {
  const options = canComment(role) ? OPTIONS : OPTIONS.filter(({ kind }) => kind === 'note')
  return (
    <BubbleMenu
      editor={editor}
      // The default hides the menu for readers, who may still write private notes.
      shouldShow={({ state }) => !state.selection.empty}
      className="z-20 flex rounded-lg border border-sage-200 bg-white p-1 shadow-lg print:hidden dark:border-sage-700 dark:bg-sage-800"
    >
      {options.map(({ kind, label }) => (
        <button
          key={kind}
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(kind)}
          className="whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-medium text-sage-700 hover:bg-sage-100 cursor-pointer dark:text-sage-100 dark:hover:bg-sage-700"
        >
          {label}
        </button>
      ))}
    </BubbleMenu>
  )
}
