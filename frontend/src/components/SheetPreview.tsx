import { useMemo } from 'react'
import { SheetCalculator } from '../lib/formulas'
import { cellName } from '../lib/sheet'
import type { SheetData } from '../types/api'

const ROWS = [0, 1, 2, 3, 4, 5]
const COLUMNS = [0, 1, 2]

export function SheetPreview({ sheet }: { sheet: SheetData }) {
  const calculator = useMemo(() => new SheetCalculator(sheet.cells), [sheet])
  return (
    <table className="w-full table-fixed border-collapse text-[0.6875rem] text-sage-800 dark:text-sage-300">
      <tbody>
        {ROWS.map((row) => (
          <tr key={row}>
            {COLUMNS.map((column) => {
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
