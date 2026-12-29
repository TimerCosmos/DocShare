import { useMemo } from 'react'
import { SheetCalculator } from '../lib/formulas'
import { cellName } from '../lib/sheet'
import type { SheetData } from '../types/api'

interface SheetPreviewProps {
  sheet: SheetData
  rows?: number
  columns?: number
}

export function SheetPreview({ sheet, rows = 6, columns = 3 }: SheetPreviewProps) {
  const calculator = useMemo(() => new SheetCalculator(sheet.cells), [sheet])
  return (
    <table className="w-full table-fixed border-collapse text-[0.6875rem] text-sage-800 dark:text-sage-300">
      <tbody>
        {Array.from({ length: rows }, (_, row) => (
          <tr key={row}>
            {Array.from({ length: columns }, (_, column) => {
              const value = calculator.display(cellName({ row, column }))
              return (
                <td
                  key={column}
                  className={`h-6 truncate border border-sage-200 px-1.5 dark:border-sage-700 ${
                    typeof value === 'number' ? 'text-right tabular-nums' : ''
                  }`}
                >
                  {value}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
