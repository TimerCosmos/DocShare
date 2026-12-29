import { useEditorState, type Editor } from '@tiptap/react'

interface OutlineHeading {
  position: number
  level: number
  text: string
}

const INDENT: Record<number, string> = { 1: 'pl-2', 2: 'pl-5', 3: 'pl-8' }

function collectHeadings(editor: Editor): OutlineHeading[] {
  const headings: OutlineHeading[] = []
  editor.state.doc.descendants((node, position) => {
    if (node.type.name === 'heading' && node.textContent.trim()) {
      headings.push({ position, level: Number(node.attrs.level), text: node.textContent })
    }
    return !node.isTextblock
  })
  return headings
}

export function DocumentOutline({ editor }: { editor: Editor | null }) {
  const headings =
    useEditorState({
      editor,
      selector: ({ editor: current }) => (current ? collectHeadings(current) : []),
    }) ?? []

  function scrollTo(position: number) {
    const target = editor?.view.nodeDOM(position)
    if (target instanceof HTMLElement) target.scrollIntoView({ block: 'start' })
  }

  return (
    <nav aria-label="Document outline">
      <h2 className="px-2 text-sm font-semibold text-sage-700 dark:text-sage-300">Outline</h2>
      {headings.length === 0 ? (
        <p className="mt-2 px-2 text-sm text-sage-500 dark:text-sage-400">
          Headings you add will appear here.
        </p>
      ) : (
        <ul className="mt-2 space-y-0.5">
          {headings.map((heading) => (
            <li key={heading.position}>
              <button
                type="button"
                onClick={() => scrollTo(heading.position)}
                className={`w-full truncate rounded-md py-1.5 pr-2 text-left text-sm text-sage-600 hover:bg-sage-200 hover:text-sage-900 cursor-pointer dark:text-sage-400 dark:hover:bg-sage-800 dark:hover:text-sage-100 ${INDENT[heading.level] ?? 'pl-2'}`}
              >
                {heading.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  )
}
