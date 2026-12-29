import type { SheetData } from '../types/api'
import { SheetCalculator } from './formulas'

// The grid size mirrors backend/app/sheet_limits.py.
export const COLUMN_COUNT = 26
export const MAX_ROWS = 500
export const MAX_CELL_LENGTH = 1000
export const EMPTY_SHEET: SheetData = { rows: 50, cells: {} }

export interface CellPosition {
  row: number
  column: number
}

export function columnName(column: number): string {
  return String.fromCharCode(65 + column)
}

export function cellName({ row, column }: CellPosition): string {
  return `${columnName(column)}${row + 1}`
}

export function cellPosition(name: string | null): CellPosition | null {
  const match = /^([A-Z])(\d{1,3})$/.exec(name ?? '')
  return match ? { row: Number(match[2]) - 1, column: match[1].charCodeAt(0) - 65 } : null
}

/** Writes a block of values from the given cell, dropping anything past the edge of the grid. */
export function writeCells(sheet: SheetData, start: CellPosition, values: string[][]): SheetData {
  const cells = { ...sheet.cells }
  values.forEach((line, rowOffset) => {
    line.forEach((value, columnOffset) => {
      const position = { row: start.row + rowOffset, column: start.column + columnOffset }
      if (position.row >= MAX_ROWS || position.column >= COLUMN_COUNT) return
      const name = cellName(position)
      if (value === '') delete cells[name]
      else cells[name] = value.slice(0, MAX_CELL_LENGTH)
    })
  })
  const rows = Math.min(MAX_ROWS, Math.max(sheet.rows, start.row + values.length))
  return { rows, cells }
}

/** Reads tab-separated text, the format spreadsheets put on the clipboard. */
export function parseClipboard(text: string): string[][] {
  const rows: string[][] = [[]]
  const pattern = /(?:"((?:[^"]|"")*)"(?=[\t\r\n]|$)|([^\t\r\n]*))(\t|\r?\n|\r|$)/y
  while (pattern.lastIndex < text.length) {
    const match = pattern.exec(text)
    if (!match) break
    rows[rows.length - 1].push(match[1]?.replaceAll('""', '"') ?? match[2] ?? '')
    if (match[3] !== '\t' && pattern.lastIndex < text.length) rows.push([])
  }
  return rows
}

/** The calculated values, cut to the area that holds content. */
export function calculatedRows(sheet: SheetData): string[][] {
  let lastRow = -1
  let lastColumn = -1
  for (const name of Object.keys(sheet.cells)) {
    lastRow = Math.max(lastRow, Number(name.slice(1)) - 1)
    lastColumn = Math.max(lastColumn, name.charCodeAt(0) - 65)
  }
  const calculator = new SheetCalculator(sheet.cells)
  return Array.from({ length: lastRow + 1 }, (_, row) =>
    Array.from({ length: lastColumn + 1 }, (__, column) =>
      String(calculator.display(cellName({ row, column }))),
    ),
  )
}

export function toCsv(sheet: SheetData): string {
  const encode = (value: string) => {
    // Text starting like a formula could run when the file is opened in another spreadsheet.
    const safe = /^[=+\-@\t\r]/.test(value) && Number.isNaN(Number(value)) ? `'${value}` : value
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
  }
  return calculatedRows(sheet)
    .map((row) => `${row.map(encode).join(',')}\r\n`)
    .join('')
}
