import { EditorContent, useEditor } from '@tiptap/react'
import { BackgroundColor, Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style'
import StarterKit from '@tiptap/starter-kit'
import { useDocumentFonts } from '../hooks/useDocumentFonts'
import { useAutosave } from '../hooks/useAutosave'
import { downloadText } from '../lib/download'
import { toMarkdown } from '../lib/exportMarkdown'
import { ListStyle } from '../lib/listStyle'
import type { DocumentDetail } from '../types/api'
import { DocumentDetails } from './DocumentDetails'
import { DocumentOutline } from './DocumentOutline'
import { EditorShell } from './EditorShell'
import { EditorToolbar } from './EditorToolbar'
import { ExportMenu } from './ExportMenu'

export interface FileEditorProps {
  doc: DocumentDetail
  onReloadRequested: () => Promise<void>
}

export function TextEditor({ doc, onReloadRequested }: FileEditorProps) {
  const canEdit = doc.current_user_role !== 'viewer'
  const initialContent = doc.content_html || '<p></p>'
  const autosave = useAutosave({
    documentId: doc.id,
    kind: 'document',
    initialDraft: { title: doc.title, content: initialContent },
    initialVersion: doc.version,
    enabled: canEdit,
  })

  const fonts = useDocumentFonts(doc.id)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: !canEdit },
      }),
      TextStyle,
      Color,
      BackgroundColor,
      FontFamily,
      FontSize,
      ListStyle,
    ],
    editable: canEdit,
    content: initialContent,
    onCreate({ editor: createdEditor }) {
      // Tiptap may normalize stored HTML; that alone is not an unsaved change.
      autosave.setBaseline({ content: createdEditor.getHTML() })
    },
    onUpdate({ editor: activeEditor }) {
      autosave.update({ content: activeEditor.getHTML() })
    },
  })

  return (
    <EditorShell
      doc={doc}
      autosave={autosave}
      getPlainText={() => editor?.getText() ?? ''}
      onReloadRequested={onReloadRequested}
      renderExport={(title) => (
        <ExportMenu
          fileLabel="Markdown"
          fileHint="Downloads a .md file"
          onDownload={() => {
            if (editor) downloadText(title, 'md', toMarkdown(editor.getJSON()), 'text/markdown')
          }}
        />
      )}
    >
      {canEdit && <EditorToolbar editor={editor} fonts={fonts} />}

      <div className="flex min-h-0 flex-1 print:block">
        <aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-sage-200 p-4 lg:block print:hidden dark:border-sage-800">
          <DocumentOutline editor={editor} />
        </aside>

        <main className="min-w-0 flex-1 overflow-y-auto px-3 py-6 sm:px-6 print:overflow-visible print:p-0">
          <div
            className={`doc-editor mx-auto min-h-full w-full max-w-[54rem] rounded-sm border border-sage-200 bg-white px-6 py-10 sm:px-16 sm:py-14 print:max-w-none print:border-0 print:p-0 dark:border-sage-800 dark:bg-sage-900 dark:print:bg-white ${
              canEdit ? 'cursor-text' : 'cursor-default'
            }`}
          >
            <EditorContent editor={editor} />
          </div>
        </main>

        <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-sage-200 p-5 xl:block print:hidden dark:border-sage-800">
          <DocumentDetails editor={editor} doc={doc} />
        </aside>
      </div>
    </EditorShell>
  )
}
