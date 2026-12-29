import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from 'react'
import { SheetCalculator, type CellValue } from '../lib/formulas'
import {
  cellName,
  cellPosition,
  COLUMN_COUNT,
  columnName,
  MAX_CELL_LENGTH,
  parseClipboard,
  writeCells,
  type CellPosition,
} from '../lib/sheet'
import { personColor, type PersonHere } from '../lib/liveEvents'
import type { Comment, CommentKind, SheetData } from '../types/api'

interface SheetGridProps {
  sheet: SheetData
  readOnly: boolean
  selected: CellPosition
  onSelectedChange: Dispatch<SetStateAction<CellPosition>>
  /** Open comments by cell name. Each kind has its own corner mark. */
  commentsByCell: ReadonlyMap<string, Comment[]>
  /** Other people who have the sheet open. */
  people: PersonHere[]
  onChange: (sheet: SheetData) => void
}

interface Draft {
  text: string
  /** Where the user is typing: in the grid cell or in the bar above it. */
  source: 'cell' | 'bar'
}

const COLUMNS = Array.from({ length: COLUMN_COUNT }, (_, column) => column)
const headerCell =
  'border-b border-r border-sage-200 bg-sage-100 text-xs font-medium text-sage-600 dark:border-sage-700 dark:bg-sage-800 dark:text-sage-300'

const ARROWS: Record<string, [row: number, column: number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

export function SheetGrid({
  sheet,
  readOnly,
  selected,
  onSelectedChange: setSelected,
  commentsByCell,
  people,
  onChange,
}: SheetGridProps) {
  const [draft, setDraftState] = useState<Draft | null>(null)
  // Read by blur handlers, which can run before the state change above has rendered.
  const draftRef = useRef<Draft | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)

  function setDraft(next: Draft | null) {
    draftRef.current = next
    setDraftState(next)
  }

  const peopleByRow = useMemo(() => {
    const byRow = new Map<number, PersonHere[]>()
    for (const person of people) {
      const row = cellPosition(person.position)?.row
      if (row !== undefined) byRow.set(row, [...(byRow.get(row) ?? []), person])
    }
    return byRow
  }, [people])

  const calculator = useMemo(() => new SheetCalculator(sheet.cells), [sheet.cells])
  const selectedName = cellName(selected)
  const selectedInput = sheet.cells[selectedName] ?? ''

  useEffect(() => {
    gridRef.current
      ?.querySelector(`[data-cell="${selectedName}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selectedName])

  function moveBy(rows: number, columns: number) {
    setSelected(({ row, column }) => ({
      row: Math.min(sheet.rows - 1, Math.max(0, row + rows)),
      column: Math.min(COLUMN_COUNT - 1, Math.max(0, column + columns)),
    }))
  }

  function commitDraft() {
    const text = draftRef.current?.text
    setDraft(null)
    if (text !== undefined && text !== selectedInput) {
      onChange(writeCells(sheet, selected, [[text]]))
    }
  }

  function finishEditing(rows: number, columns: number) {
    commitDraft()
    moveBy(rows, columns)
    gridRef.current?.focus()
  }

  function handleEditKeyDown(event: KeyboardEvent) {
    event.stopPropagation()
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      finishEditing(event.shiftKey ? -1 : 1, 0)
    } else if (event.key === 'Tab') {
      event.preventDefault()
      finishEditing(0, event.shiftKey ? -1 : 1)
    } else if (event.key === 'Escape') {
      setDraft(null)
      gridRef.current?.focus()
    }
  }

  function handleGridKeyDown(event: KeyboardEvent) {
    const arrow = ARROWS[event.key]
    if (arrow && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      moveBy(...arrow)
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey || readOnly) return
    if (event.key === 'Enter' || event.key === 'F2') {
      event.preventDefault()
      setDraft({ text: selectedInput, source: 'cell' })
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      if (selectedInput) onChange(writeCells(sheet, selected, [['']]))
    } else if (event.key.length === 1) {
      event.preventDefault()
      setDraft({ text: event.key, source: 'cell' })
    }
  }

  function handleCopy(event: ClipboardEvent) {
    if (draft !== null) return
    event.preventDefault()
    event.clipboardData.setData('text/plain', String(calculator.display(selectedName)))
  }

  function handlePaste(event: ClipboardEvent) {
    if (draft !== null || readOnly) return
    event.preventDefault()
    onChange(writeCells(sheet, selected, parseClipboard(event.clipboardData.getData('text/plain'))))
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-sage-900">
      <div className="flex shrink-0 items-center border-b border-sage-200 dark:border-sage-700">
        <span
          aria-live="polite"
          className="w-14 shrink-0 border-r border-sage-200 py-3.5 text-center text-sm font-medium text-sage-700 dark:border-sage-700 dark:text-sage-200"
        >
          {selectedName}
        </span>
        <input
          type="text"
          aria-label="Cell contents"
          maxLength={MAX_CELL_LENGTH}
          readOnly={readOnly}
          placeholder={readOnly ? undefined : 'Type a value or a formula, such as =SUM(A1:A5)'}
          value={draft?.text ?? selectedInput}
          onChange={(event) => setDraft({ text: event.target.value, source: 'bar' })}
          onKeyDown={handleEditKeyDown}
          onBlur={commitDraft}
          className="min-w-0 flex-1 bg-transparent py-3.5 pl-3 pr-24 font-mono text-sm text-sage-900 placeholder:font-sans placeholder:text-sage-500 focus:outline-none dark:text-sage-100 dark:placeholder:text-sage-400"
        />
      </div>

      <div
        ref={gridRef}
        role="grid"
        aria-label="Sheet"
        aria-readonly={readOnly}
        aria-activedescendant={`cell-${selectedName}`}
        tabIndex={0}
        onKeyDown={handleGridKeyDown}
        onCopy={handleCopy}
        onPaste={handlePaste}
        className="relative min-h-0 flex-1 scroll-pl-14 scroll-pt-8 overflow-auto focus:outline-none print:overflow-visible"
      >
        <table className="table-fixed border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th
                aria-label="Row"
                className={`${headerCell} sticky left-0 top-0 z-20 w-14 min-w-14`}
              />
              {COLUMNS.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className={`${headerCell} sticky top-0 z-10 h-8 w-32 min-w-32`}
                >
                  {columnName(column)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: sheet.rows }, (_, row) => (
              <SheetRow
                key={row}
                row={row}
                calculator={calculator}
                commentsByCell={commentsByCell}
                people={peopleByRow.get(row)}
                selectedColumn={selected.row === row ? selected.column : null}
                draft={selected.row === row ? draft : null}
                onSelect={(column) => {
                  setSelected({ row, column })
                  gridRef.current?.focus()
                }}
                onEdit={() => {
                  if (!readOnly) setDraft({ text: selectedInput, source: 'cell' })
                }}
                onDraftChange={(text) => setDraft({ text, source: 'cell' })}
                onEditKeyDown={handleEditKeyDown}
                onEditBlur={commitDraft}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

interface SheetRowProps {
  row: number
  calculator: SheetCalculator
  commentsByCell: ReadonlyMap<string, Comment[]>
  people: PersonHere[] | undefined
  selectedColumn: number | null
  draft: Draft | null
  onSelect: (column: number) => void
  onEdit: () => void
  onDraftChange: (text: string) => void
  onEditKeyDown: (event: KeyboardEvent) => void
  onEditBlur: () => void
}

const CORNERS: Record<CommentKind, { label: string; style: string }> = {
  comment: {
    label: 'Has a comment',
    style: 'right-0 top-0 border-r-amber-500 border-t-amber-500',
  },
  suggestion: {
    label: 'Has a suggestion',
    style: 'bottom-0 right-0 border-b-brand-500 border-r-brand-500',
  },
  note: {
    label: 'Has a private note',
    style: 'left-0 top-0 border-l-sage-400 border-t-sage-400',
  },
}

function CornerMarks({ comments = [] }: { comments?: Comment[] }) {
  const kinds = new Set(comments.map((comment) => comment.kind))
  return [...kinds].map((kind) => (
    <span
      key={kind}
      role="img"
      aria-label={CORNERS[kind].label}
      className={`absolute border-[5px] border-transparent ${CORNERS[kind].style}`}
    />
  ))
}

function CellPerson({ person }: { person: PersonHere }) {
  const color = personColor(person.user_id)
  return (
    <span
      style={{ borderColor: color }}
      className="pointer-events-none absolute inset-0 border-2 print:hidden"
    >
      <span
        style={{ backgroundColor: color }}
        className="absolute bottom-0 left-0 max-w-20 truncate px-1 text-[0.625rem] leading-3.5 font-medium text-white"
      >
        {person.name}
      </span>
    </span>
  )
}

function displayStyle(value: CellValue): string {
  if (typeof value === 'number') return 'text-right tabular-nums'
  return /^#[A-Z/0-9]+[!?]$/.test(value) ? 'text-red-600 dark:text-red-400' : ''
}

const SheetRow = memo(
  function SheetRow({
    row,
    calculator,
    commentsByCell,
    people,
    selectedColumn,
    draft,
    onSelect,
    onEdit,
    onDraftChange,
    onEditKeyDown,
    onEditBlur,
  }: SheetRowProps) {
    return (
      <tr>
        <th scope="row" className={`${headerCell} sticky left-0 z-10`}>
          {row + 1}
        </th>
        {COLUMNS.map((column) => {
          const name = cellName({ row, column })
          const isSelected = selectedColumn === column
          const value = calculator.display(name)
          const peopleOnCell = people?.filter((person) => person.position === name)
          return (
            <td
              key={column}
              id={`cell-${name}`}
              role="gridcell"
              data-cell={name}
              aria-selected={isSelected}
              onMouseDown={(event) => {
                if (event.target instanceof HTMLInputElement) return
                event.preventDefault()
                onSelect(column)
              }}
              onDoubleClick={onEdit}
              className={`relative h-8 max-w-32 truncate border-b border-r border-sage-200 px-2 text-sage-900 cursor-cell dark:border-sage-800 dark:text-sage-100 ${displayStyle(value)} ${
                isSelected ? 'outline-2 -outline-offset-2 outline-brand-500' : ''
              }`}
            >
              {isSelected && draft?.source === 'cell' ? (
                <input
                  type="text"
                  aria-label={`Edit ${name}`}
                  autoFocus
                  maxLength={MAX_CELL_LENGTH}
                  value={draft.text}
                  onChange={(event) => onDraftChange(event.target.value)}
                  onKeyDown={onEditKeyDown}
                  onBlur={onEditBlur}
                  className="w-full bg-transparent text-left focus:outline-none"
                />
              ) : (
                (isSelected && draft?.text) || value
              )}
              <CornerMarks comments={commentsByCell.get(name)} />
              {peopleOnCell?.map((person) => (
                <CellPerson key={person.user_id} person={person} />
              ))}
            </td>
          )
        })}
      </tr>
    )
  },
  // Handlers change on every render, but only the selected row uses ones that read current state.
  (before, after) =>
    before.calculator === after.calculator &&
    before.commentsByCell === after.commentsByCell &&
    before.people === after.people &&
    before.selectedColumn === null &&
    after.selectedColumn === null,
)
