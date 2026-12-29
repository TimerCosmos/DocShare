import { useMemo } from 'react'
import { compareSheets, compareText } from '../lib/compareVersions'
import type { DocumentVersionDetail, SheetData } from '../types/api'

interface VersionChangesProps {
  older: DocumentVersionDetail
  newer: DocumentVersionDetail
}

const removed = 'bg-red-100 text-red-900 line-through dark:bg-red-950 dark:text-red-200'
const added = 'bg-brand-100 text-brand-900 no-underline dark:bg-brand-900 dark:text-brand-50'

export function VersionChanges({ older, newer }: VersionChangesProps) {
  return (
    <div className="space-y-3 text-sm text-sage-800 dark:text-sage-200">
      {older.title !== newer.title && (
        <p>
          Title: <del className={removed}>{older.title}</del>{' '}
          <ins className={added}>{newer.title}</ins>
        </p>
      )}
      {older.sheet_data && newer.sheet_data ? (
        <CellChanges older={older.sheet_data} newer={newer.sheet_data} />
      ) : (
        <TextChanges older={older} newer={newer} />
      )}
    </div>
  )
}

function TextChanges({ older, newer }: VersionChangesProps) {
  const changes = useMemo(() => compareText(older, newer), [older, newer])
  if (!changes.some((change) => change.added || change.removed)) {
    return (
      <p>
        {older.content_html === newer.content_html
          ? 'The text is the same in both versions.'
          : 'Only the formatting changed. The words are the same.'}
      </p>
    )
  }
  return (
    <p className="whitespace-pre-wrap break-words text-base leading-relaxed">
      {changes.map((change, index) =>
        change.removed ? (
          <del key={index} className={removed}>
            {change.value}
          </del>
        ) : change.added ? (
          <ins key={index} className={added}>
            {change.value}
          </ins>
        ) : (
          <span key={index}>{change.value}</span>
        ),
      )}
    </p>
  )
}

function CellChanges({ older, newer }: { older: SheetData; newer: SheetData }) {
  const cells = useMemo(() => compareSheets(older, newer), [older, newer])
  if (cells.length === 0) return <p>All cells are the same in both versions.</p>
  return (
    <table className="w-full table-fixed text-left">
      <thead className="text-xs text-sage-600 dark:text-sage-400">
        <tr>
          <th className="w-16 py-1.5 font-medium">Cell</th>
          <th className="py-1.5 font-medium">Before</th>
          <th className="py-1.5 font-medium">After</th>
        </tr>
      </thead>
      <tbody>
        {cells.map((cell) => (
          <tr key={cell.name} className="border-t border-sage-200 dark:border-sage-700">
            <td className="py-1.5 font-medium">{cell.name}</td>
            <td className="break-words py-1.5 pr-3">
              {cell.before ? <del className={removed}>{cell.before}</del> : 'Empty'}
            </td>
            <td className="break-words py-1.5">
              {cell.after ? <ins className={added}>{cell.after}</ins> : 'Empty'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
