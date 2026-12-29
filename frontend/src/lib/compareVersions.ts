import { diffWordsWithSpace, type ChangeObject } from 'diff'
import type { DocumentVersionDetail, SheetData } from '../types/api'

const BLOCK_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'LI', 'PRE', 'BLOCKQUOTE', 'UL', 'OL', 'HR'])

/** The text of saved HTML with one line per paragraph, list item or line break. */
export function htmlToText(html: string): string {
  let text = ''
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? ''
    if (node.nodeName === 'BR') text += '\n'
    const isBlock = BLOCK_TAGS.has(node.nodeName)
    if (isBlock && text && !text.endsWith('\n')) text += '\n'
    node.childNodes.forEach(visit)
    if (isBlock && text && !text.endsWith('\n')) text += '\n'
  }
  visit(new DOMParser().parseFromString(html, 'text/html').body)
  return text.trimEnd()
}

export type TextChange = ChangeObject<string>

export function compareText(
  older: DocumentVersionDetail,
  newer: DocumentVersionDetail,
): TextChange[] {
  return diffWordsWithSpace(htmlToText(older.content_html), htmlToText(newer.content_html))
}

export interface CellChange {
  name: string
  before: string
  after: string
}

export function compareSheets(older: SheetData, newer: SheetData): CellChange[] {
  const names = new Set([...Object.keys(older.cells), ...Object.keys(newer.cells)])
  return [...names]
    .map((name) => ({
      name,
      before: older.cells[name] ?? '',
      after: newer.cells[name] ?? '',
    }))
    .filter((cell) => cell.before !== cell.after)
    .sort(
      (a, b) => Number(a.name.slice(1)) - Number(b.name.slice(1)) || a.name.localeCompare(b.name),
    )
}
