import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { useCallback, useEffect, useMemo } from 'react'
import {
  BackgroundColor,
  Color,
  FontFamily,
  FontSize,
  TextStyle,
} from '@tiptap/extension-text-style'
import StarterKit from '@tiptap/starter-kit'
import { useCommentHover } from '../hooks/useCommentHover'
import { useComments } from '../hooks/useComments'
import { useSidePanel } from '../hooks/useSidePanel'
import { useDocumentFonts } from '../hooks/useDocumentFonts'
import { useAutosave } from '../hooks/useAutosave'
import { useLiveDocument } from '../hooks/useLiveDocument'
import {
  CommentMarks,
  commentRange,
  findQuote,
  textInRange,
  updateMarks,
} from '../lib/commentMarks'
import { downloadText } from '../lib/download'
import { toMarkdown } from '../lib/exportMarkdown'
import { ListStyle } from '../lib/listStyle'
import { applyRemoteContent, PeerCarets, showPeers } from '../lib/peerCarets'
import { canEdit } from '../lib/roles'
import type { Comment, DocumentDetail } from '../types/api'
import { CommentHoverCard } from './CommentHoverCard'
import type { Annotations } from './CommentsTab'
import { DocumentDetails } from './DocumentDetails'
import { DocumentOutline } from './DocumentOutline'
import { EditorShell } from './EditorShell'
import { EditorToolbar } from './EditorToolbar'
import { ExportMenu } from './ExportMenu'
import { SelectionMenu } from './SelectionMenu'

export interface FileEditorProps {
  doc: DocumentDetail
  onReloadRequested: () => Promise<void>
}

export function TextEditor({ doc, onReloadRequested }: FileEditorProps) {
  const mayEdit = canEdit(doc.current_user_role)
  const initialContent = doc.content_html || '<p></p>'
  const autosave = useAutosave({
    documentId: doc.id,
    kind: 'document',
    initialDraft: { title: doc.title, content: initialContent },
    initialVersion: doc.version,
    enabled: mayEdit,
  })

  const fonts = useDocumentFonts(doc.id)
  const comments = useComments(doc.id)
  const { open: openComments, activeId, setActiveId } = comments
  const panel = useSidePanel()
  const { isOpen: isPanelOpen, open: openPanel } = panel

  const handleAvatarClick = useCallback(
    (commentId: string) => {
      setActiveId(commentId)
      openPanel('comment')
    },
    [openPanel, setActiveId],
  )

  // Kept between renders, because Tiptap reconfigures itself whenever it is given a new list.
  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: !mayEdit },
      }),
      TextStyle,
      Color,
      BackgroundColor,
      FontFamily,
      FontSize,
      ListStyle,
      CommentMarks.configure({ onSelect: handleAvatarClick }),
      PeerCarets,
    ],
    [mayEdit, handleAvatarClick],
  )

  const editor = useEditor({
    extensions,
    editable: mayEdit,
    content: initialContent,
    onCreate({ editor: createdEditor }) {
      // Tiptap may normalize stored HTML; that alone is not an unsaved change.
      autosave.setBaseline({ content: createdEditor.getHTML() })
    },
    onUpdate({ editor: activeEditor }) {
      autosave.update({ content: activeEditor.getHTML() })
    },
  })

  const live = useLiveDocument(doc, autosave, (latest) => {
    if (!editor) return latest.content_html
    applyRemoteContent(editor, latest.content_html || '<p></p>')
    return editor.getHTML()
  })
  const { people, reportPosition } = live

  useEffect(() => {
    if (editor) showPeers(editor, people)
  }, [editor, people])

  // From the first click onwards, tell the others where this user is.
  useEffect(() => {
    if (!editor || !mayEdit) return
    let hasStarted = false
    const report = () => {
      hasStarted ||= editor.isFocused
      if (hasStarted) reportPosition(String(editor.state.selection.head))
    }
    editor.on('focus', report)
    editor.on('transaction', report)
    return () => {
      editor.off('focus', report)
      editor.off('transaction', report)
    }
  }, [editor, mayEdit, reportPosition])

  const selection = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return null
      const { from, to } = current.state.selection
      return { quote: textInRange(current.state.doc, { from, to }).trim(), from, to }
    },
  })
  const selectedFrom = selection?.quote ? selection.from : null
  const selectedTo = selection?.quote ? selection.to : null

  // The highlight shows what a new comment is about, or where the opened comment belongs.
  useEffect(() => {
    if (!editor) return
    let focus = null
    if (isPanelOpen && selectedFrom !== null && selectedTo !== null) {
      focus = { from: selectedFrom, to: selectedTo }
    } else if (isPanelOpen && activeId) {
      focus = { commentId: activeId }
    }
    updateMarks(editor, { comments: openComments, focus })
  }, [editor, openComments, activeId, isPanelOpen, selectedFrom, selectedTo])

  useEffect(() => {
    if (!isPanelOpen) setActiveId(null)
  }, [isPanelOpen, setActiveId])

  // Opening a comment, or closing the panel, ends the selection for a new comment.
  useEffect(() => {
    if (editor && (activeId || !isPanelOpen)) {
      editor.commands.setTextSelection(editor.state.selection.to)
    }
  }, [editor, activeId, isPanelOpen])

  function locate(comment: Comment) {
    if (!editor) return null
    return (
      commentRange(editor, comment.id) ?? findQuote(editor.state.doc, comment.quote, comment.anchor)
    )
  }

  const annotations: Annotations = {
    comments,
    panel,
    target: {
      quote: selection?.quote.slice(0, 2000) ?? '',
      anchor: selection?.quote ? String(selection.from) : null,
      label: null,
    },
    reveal(comment) {
      const range = locate(comment)
      if (!editor || !range) return
      const { node } = editor.view.domAtPos(range.from)
      const element = node instanceof Element ? node : node.parentElement
      element?.scrollIntoView({ block: 'center' })
    },
    apply(comment) {
      const range = locate(comment)
      if (!editor || !range || textInRange(editor.state.doc, range) !== comment.quote) return false
      const { tr } = editor.state
      // insertText keeps the formatting of the text it replaces.
      editor.view.dispatch(
        comment.replacement
          ? tr.insertText(comment.replacement, range.from, range.to)
          : tr.delete(range.from, range.to),
      )
      return true
    },
  }

  const { hover, hoverHandlers } = useCommentHover((target) => {
    const element = target.closest<HTMLElement>('.comment-avatars')
    if (!element) return null
    const ids = element.dataset.commentIds?.split(',') ?? []
    return { element, comments: openComments.filter((comment) => ids.includes(comment.id)) }
  })

  return (
    <EditorShell
      doc={doc}
      autosave={autosave}
      live={live}
      getPlainText={() => editor?.getText() ?? ''}
      annotations={annotations}
      details={<DocumentDetails editor={editor} doc={doc} />}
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
      {mayEdit && <EditorToolbar editor={editor} fonts={fonts} />}

      <div className="flex min-h-0 flex-1 print:block">
        <aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-sage-200 p-4 lg:block print:hidden dark:border-sage-800">
          <DocumentOutline editor={editor} />
        </aside>

        <main
          {...hoverHandlers}
          className="min-w-0 flex-1 overflow-y-auto px-3 py-6 sm:px-6 print:overflow-visible print:p-0"
        >
          <div
            className={`doc-editor mx-auto min-h-full w-full max-w-[54rem] rounded-sm border border-sage-200 bg-white px-6 py-10 sm:px-16 sm:py-14 print:max-w-none print:border-0 print:p-0 dark:border-sage-800 dark:bg-sage-900 dark:print:bg-white ${
              mayEdit ? 'cursor-text' : 'cursor-default'
            }`}
          >
            <EditorContent editor={editor} />
            {editor && !isPanelOpen && (
              <SelectionMenu editor={editor} role={doc.current_user_role} onPick={openPanel} />
            )}
          </div>
        </main>
        <CommentHoverCard hover={hover} />
      </div>
    </EditorShell>
  )
}
