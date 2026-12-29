import { useEditorState, type Editor } from '@tiptap/react'

interface EditorToolbarProps {
  editor: Editor | null
  disabled?: boolean
}

interface ToolbarButtonProps {
  label: string
  title: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}

function ToolbarButton({
  label,
  title,
  active = false,
  disabled = false,
  onClick,
  children,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={title}
      disabled={disabled}
      onMouseDown={(event) => {
        // Prevent losing editor text selection when clicking toolbar buttons
        event.preventDefault()
      }}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? 'bg-blue-100 text-blue-800 ring-1 ring-inset ring-blue-300 dark:bg-blue-950 dark:text-blue-200 dark:ring-blue-700'
          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
      }`}
    >
      {children}
    </button>
  )
}

export function EditorToolbar({ editor, disabled = false }: EditorToolbarProps) {
  const state = useEditorState({
    editor,
    selector: (ctx) => {
      const current = ctx.editor
      if (!current) {
        return {
          bold: false,
          italic: false,
          underline: false,
          h1: false,
          h2: false,
          h3: false,
          bulletList: false,
          orderedList: false,
          canUndo: false,
          canRedo: false,
        }
      }
      return {
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        h1: current.isActive('heading', { level: 1 }),
        h2: current.isActive('heading', { level: 2 }),
        h3: current.isActive('heading', { level: 3 }),
        bulletList: current.isActive('bulletList'),
        orderedList: current.isActive('orderedList'),
        canUndo: current.can().chain().focus().undo().run(),
        canRedo: current.can().chain().focus().redo().run(),
      }
    },
  })

  const controlsDisabled = disabled || !editor

  return (
    <div
      role="toolbar"
      aria-label="Formatting toolbar"
      className="border-b border-slate-200 bg-white/95 backdrop-blur sticky top-0 z-10 dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-1 px-4 py-2 sm:px-6">
        <div className="flex items-center gap-0.5">
          <ToolbarButton
            label="Undo"
            title="Undo (Ctrl+Z)"
            disabled={controlsDisabled || !state?.canUndo}
            onClick={() => editor?.chain().focus().undo().run()}
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 6.5 4 10l3.5 3.5" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10h8a3.5 3.5 0 1 1 0 7H10" />
            </svg>
          </ToolbarButton>
          <ToolbarButton
            label="Redo"
            title="Redo (Ctrl+Y)"
            disabled={controlsDisabled || !state?.canRedo}
            onClick={() => editor?.chain().focus().redo().run()}
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12.5 6.5 16 10l-3.5 3.5" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 10h-8a3.5 3.5 0 1 0 0 7H10" />
            </svg>
          </ToolbarButton>
        </div>

        <span className="mx-1.5 h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

        <div className="flex items-center gap-0.5">
          <ToolbarButton
            label="Bold"
            title="Bold (Ctrl+B)"
            active={Boolean(state?.bold)}
            disabled={controlsDisabled}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <span className="font-bold">B</span>
          </ToolbarButton>
          <ToolbarButton
            label="Italic"
            title="Italic (Ctrl+I)"
            active={Boolean(state?.italic)}
            disabled={controlsDisabled}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <span className="italic font-serif text-base">I</span>
          </ToolbarButton>
          <ToolbarButton
            label="Underline"
            title="Underline (Ctrl+U)"
            active={Boolean(state?.underline)}
            disabled={controlsDisabled}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
          >
            <span className="underline underline-offset-2">U</span>
          </ToolbarButton>
        </div>

        <span className="mx-1.5 h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

        <div className="flex items-center gap-0.5">
          <ToolbarButton
            label="Heading 1"
            title="Heading 1"
            active={Boolean(state?.h1)}
            disabled={controlsDisabled}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
          >
            H1
          </ToolbarButton>
          <ToolbarButton
            label="Heading 2"
            title="Heading 2"
            active={Boolean(state?.h2)}
            disabled={controlsDisabled}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            H2
          </ToolbarButton>
          <ToolbarButton
            label="Heading 3"
            title="Heading 3"
            active={Boolean(state?.h3)}
            disabled={controlsDisabled}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            H3
          </ToolbarButton>
        </div>

        <span className="mx-1.5 h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

        <div className="flex items-center gap-0.5">
          <ToolbarButton
            label="Bulleted list"
            title="Bulleted list"
            active={Boolean(state?.bulletList)}
            disabled={controlsDisabled}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
              <circle cx="4" cy="5.5" r="1" fill="currentColor" stroke="none" />
              <circle cx="4" cy="10" r="1" fill="currentColor" stroke="none" />
              <circle cx="4" cy="14.5" r="1" fill="currentColor" stroke="none" />
              <path strokeLinecap="round" d="M8 5.5h8.5M8 10h8.5M8 14.5h8.5" />
            </svg>
          </ToolbarButton>
          <ToolbarButton
            label="Numbered list"
            title="Numbered list"
            active={Boolean(state?.orderedList)}
            disabled={controlsDisabled}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path strokeLinecap="round" d="M8.5 5.5h8M8.5 10h8M8.5 14.5h8" />
              <text x="2.2" y="7" fontSize="5.5" fill="currentColor" stroke="none" fontFamily="sans-serif">1</text>
              <text x="2.2" y="11.5" fontSize="5.5" fill="currentColor" stroke="none" fontFamily="sans-serif">2</text>
              <text x="2.2" y="16" fontSize="5.5" fill="currentColor" stroke="none" fontFamily="sans-serif">3</text>
            </svg>
          </ToolbarButton>
        </div>
      </div>
    </div>
  )
}
