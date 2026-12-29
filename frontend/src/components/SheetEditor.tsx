import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useAutosave } from '../hooks/useAutosave'
import { useCommentHover } from '../hooks/useCommentHover'
import { useComments } from '../hooks/useComments'
import { useLiveDocument } from '../hooks/useLiveDocument'
import { useSidePanel } from '../hooks/useSidePanel'
import { downloadText } from '../lib/download'
import { canEdit } from '../lib/roles'
import {
  calculatedRows,
  cellName,
  cellPosition,
  EMPTY_SHEET,
  MAX_ROWS,
  toCsv,
  writeCells,
  type CellPosition,
} from '../lib/sheet'
import type { Comment, SheetData } from '../types/api'
import { secondaryButton } from './buttonStyles'
import { CommentHoverCard } from './CommentHoverCard'
import type { Annotations } from './CommentsTab'
import { DocumentDetails } from './DocumentDetails'
import { EditorShell } from './EditorShell'
import { ExportMenu } from './ExportMenu'
import { SheetGrid } from './SheetGrid'
import type { FileEditorProps } from './TextEditor'

const UNDO_LIMIT = 100
const ROWS_TO_ADD = 50

interface History {
  past: SheetData[]
  present: SheetData
  future: SheetData[]
}

export function SheetEditor({ doc, onReloadRequested }: FileEditorProps) {
  const mayEdit = canEdit(doc.current_user_role)
  const initialSheet = doc.sheet_data ?? EMPTY_SHEET
  const [history, setHistory] = useState<History>({ past: [], present: initialSheet, future: [] })
  const sheet = history.present
  const [selected, setSelected] = useState<CellPosition>({ row: 0, column: 0 })
  const comments = useComments(doc.id)
  const panel = useSidePanel()
  const commentsByCell = useMemo(() => {
    const byCell = new Map<string, Comment[]>()
    for (const comment of comments.open) {
      if (comment.anchor) {
        byCell.set(comment.anchor, [...(byCell.get(comment.anchor) ?? []), comment])
      }
    }
    return byCell
  }, [comments.open])
  const { hover, hoverHandlers } = useCommentHover((target) => {
    const element = target.closest<HTMLElement>('[data-cell]')
    return element && { element, comments: commentsByCell.get(element.dataset.cell ?? '') ?? [] }
  })
  const autosave = useAutosave({
    documentId: doc.id,
    kind: 'sheet',
    initialDraft: { title: doc.title, content: JSON.stringify(initialSheet) },
    initialVersion: doc.version,
    enabled: mayEdit,
  })

  const live = useLiveDocument(doc, autosave, (latest) => {
    const next = latest.sheet_data ?? EMPTY_SHEET
    // Undo steps hold whole sheets, so keeping them could undo what the other person did.
    setHistory({ past: [], present: next, future: [] })
    return JSON.stringify(next)
  })
  const { people, reportPosition } = live

  // From the first move onwards, tell the others which cell this user is on.
  const startRef = useRef(selected)
  useEffect(() => {
    if (mayEdit && selected !== startRef.current) reportPosition(cellName(selected))
  }, [mayEdit, selected, reportPosition])

  function show(next: History) {
    setHistory(next)
    autosave.update({ content: JSON.stringify(next.present) })
  }

  function change(next: SheetData) {
    show({ past: [...history.past, sheet].slice(-UNDO_LIMIT), present: next, future: [] })
  }

  function undo() {
    const previous = history.past.at(-1)
    if (!previous) return
    show({
      past: history.past.slice(0, -1),
      present: previous,
      future: [sheet, ...history.future],
    })
  }

  function redo() {
    const [next, ...future] = history.future
    if (!next) return
    show({ past: [...history.past, sheet], present: next, future })
  }

  function handleShortcut(event: KeyboardEvent) {
    // While typing, the text box handles its own undo.
    if (event.target instanceof HTMLInputElement || !(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    if (key === 'z' && !event.shiftKey) undo()
    else if (key === 'y' || (key === 'z' && event.shiftKey)) redo()
    else return
    event.preventDefault()
  }

  const selectedName = cellName(selected)
  const annotations: Annotations = {
    comments,
    panel,
    target: {
      quote: sheet.cells[selectedName] ?? '',
      anchor: selectedName,
      label: selectedName,
    },
    reveal(comment) {
      const position = cellPosition(comment.anchor)
      if (position && position.row < sheet.rows) setSelected(position)
    },
    apply(comment) {
      const position = cellPosition(comment.anchor)
      if (!position || (sheet.cells[cellName(position)] ?? '') !== comment.quote) return false
      change(writeCells(sheet, position, [[comment.replacement ?? '']]))
      return true
    },
  }

  return (
    <EditorShell
      doc={doc}
      autosave={autosave}
      live={live}
      getPlainText={() =>
        calculatedRows(sheet)
          .map((row) => row.join('\t'))
          .join('\n')
      }
      annotations={annotations}
      details={<DocumentDetails editor={null} doc={doc} />}
      onReloadRequested={onReloadRequested}
      renderExport={(title) => (
        <ExportMenu
          fileLabel="CSV"
          fileHint="Downloads calculated values for Excel"
          // The leading mark makes Excel read the file as UTF-8.
          onDownload={() => downloadText(title, 'csv', `\uFEFF${toCsv(sheet)}`, 'text/csv')}
        />
      )}
    >
      <div {...hoverHandlers} onKeyDown={handleShortcut} className="flex min-h-0 flex-1 flex-col">
        <SheetGrid
          sheet={sheet}
          readOnly={!mayEdit}
          selected={selected}
          onSelectedChange={setSelected}
          commentsByCell={commentsByCell}
          people={people}
          onChange={change}
        />
        <CommentHoverCard hover={hover} />
        {mayEdit && (
          <div className="flex shrink-0 items-center gap-2 border-t border-sage-200 bg-sage-50 px-4 py-2 print:hidden dark:border-sage-800 dark:bg-sage-900">
            <button
              type="button"
              disabled={history.past.length === 0}
              onClick={undo}
              className={secondaryButton}
            >
              Undo
            </button>
            <button
              type="button"
              disabled={history.future.length === 0}
              onClick={redo}
              className={secondaryButton}
            >
              Redo
            </button>
            <button
              type="button"
              disabled={sheet.rows >= MAX_ROWS}
              onClick={() =>
                change({ ...sheet, rows: Math.min(MAX_ROWS, sheet.rows + ROWS_TO_ADD) })
              }
              className={secondaryButton}
            >
              Add {ROWS_TO_ADD} rows
            </button>
            <span className="ml-auto hidden text-xs text-sage-600 md:inline dark:text-sage-400">
              Functions: SUM, AVERAGE, MIN, MAX, COUNT
            </span>
          </div>
        )}
      </div>
    </EditorShell>
  )
}
