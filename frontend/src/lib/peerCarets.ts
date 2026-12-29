import { createDocument, Extension, type Editor } from '@tiptap/react'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, Selection, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { personColor, type PersonHere } from './liveEvents'

interface CaretState {
  people: PersonHere[]
  /** Where each caret is now. Follows this user's own edits until the next report. */
  positions: Map<number, number>
  drawn: DecorationSet
}

const caretKey = new PluginKey<CaretState>('peerCarets')
/** Marks a change that came from someone else's save. */
export const REMOTE_CHANGE = 'remoteChange'

function reportedPositions(people: PersonHere[]): Map<number, number> {
  return new Map(
    people
      .filter((person) => person.position !== null)
      .map((person) => [person.user_id, Number(person.position)]),
  )
}

function caretElement(person: PersonHere): HTMLElement {
  const caret = document.createElement('span')
  caret.className = 'peer-caret'
  caret.style.setProperty('--peer-color', personColor(person.user_id))
  // Drawn with CSS, so that the name is never part of the text.
  caret.dataset.name = person.name
  return caret
}

function draw(
  doc: ProseMirrorNode,
  people: PersonHere[],
  positions: Map<number, number>,
): DecorationSet {
  const carets = people.flatMap((person) => {
    const position = positions.get(person.user_id)
    if (position === undefined) return []
    // They may have typed text that is not saved yet, so the position can be past the end.
    const spot = Selection.near(doc.resolve(Math.min(position, doc.content.size)), -1).head
    return Decoration.widget(spot, () => caretElement(person), {
      side: 2,
      key: `${person.user_id}:${person.name}`,
      ignoreSelection: true,
    })
  })
  return DecorationSet.create(doc, carets)
}

export function showPeers(editor: Editor, people: PersonHere[]): void {
  editor.view.dispatch(editor.state.tr.setMeta(caretKey, people).setMeta('addToHistory', false))
}

/** Changes only the part that differs, so that carets, selections and comments stay in place. */
export function applyRemoteContent(editor: Editor, html: string): void {
  const { doc, selection, tr } = editor.state
  const next = createDocument(html, editor.schema)
  const start = doc.content.findDiffStart(next.content)
  const end = doc.content.findDiffEnd(next.content)
  if (start === null || !end) return
  const overlap = Math.max(0, start - Math.min(end.a, end.b))
  try {
    tr.replace(start, end.a + overlap, next.slice(start, end.b + overlap))
  } catch {
    // Some structural changes cannot be patched. The check below replaces everything instead.
  }
  const change = tr.doc.eq(next)
    ? tr
    : editor.state.tr.replaceWith(0, doc.content.size, next.content)
  // Text that arrives exactly at this user's caret goes after it, and must not carry it along.
  const place = (position: number) => change.doc.resolve(change.mapping.map(position, -1))
  change.setSelection(TextSelection.between(place(selection.anchor), place(selection.head)))
  editor.view.dispatch(
    change
      .setMeta(REMOTE_CHANGE, true)
      .setMeta('addToHistory', false)
      // This is not an edit by this user, so autosave must not see it.
      .setMeta('preventUpdate', true),
  )
}

/** Shows where other people are working, on screen only. */
export const PeerCarets = Extension.create({
  name: 'peerCarets',
  addProseMirrorPlugins() {
    return [
      new Plugin<CaretState>({
        key: caretKey,
        state: {
          init: () => ({ people: [], positions: new Map(), drawn: DecorationSet.empty }),
          apply(transaction, state) {
            const update = transaction.getMeta(caretKey) as PersonHere[] | undefined
            if (!update && !transaction.docChanged) return state
            const people = update ?? state.people
            // Their report already counts what they saved. Only local edits move a caret.
            const positions =
              update || transaction.getMeta(REMOTE_CHANGE)
                ? reportedPositions(people)
                : new Map(
                    [...state.positions].map(([id, at]) => [id, transaction.mapping.map(at, -1)]),
                  )
            return { people, positions, drawn: draw(transaction.doc, people, positions) }
          },
        },
        props: { decorations: (state) => caretKey.getState(state)?.drawn },
      }),
    ]
  },
})
