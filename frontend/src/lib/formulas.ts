/**
 * A small spreadsheet formula evaluator: arithmetic, cell references, ranges and a few functions.
 * Formulas are parsed here and never run as code.
 */

export type CellMap = Record<string, string>
export type CellValue = number | string

type Token =
  | { type: 'number'; value: number }
  | { type: 'text'; value: string }
  | { type: 'name'; value: string }
  | { type: 'symbol'; value: string }

class FormulaError extends Error {}

const TOKEN = /\s*(?:(\d+\.?\d*|\.\d+)|"((?:[^"]|"")*)"|([A-Za-z]+\d*)|([-+*/^(),:]))/y
const CELL_NAME = /^([A-Z])([1-9]\d{0,2})$/

const FUNCTIONS: Record<string, (values: number[]) => number> = {
  SUM: (values) => values.reduce((total, value) => total + value, 0),
  AVERAGE: (values) => {
    if (values.length === 0) throw new FormulaError('#DIV/0!')
    return values.reduce((total, value) => total + value, 0) / values.length
  },
  MIN: (values) => (values.length ? Math.min(...values) : 0),
  MAX: (values) => (values.length ? Math.max(...values) : 0),
  COUNT: (values) => values.length,
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  TOKEN.lastIndex = 0
  const end = source.trimEnd().length
  while (TOKEN.lastIndex < end) {
    const match = TOKEN.exec(source)
    if (!match) throw new FormulaError('#ERROR!')
    const [, number, text, name, symbol] = match
    if (number !== undefined) tokens.push({ type: 'number', value: Number(number) })
    else if (text !== undefined) tokens.push({ type: 'text', value: text.replaceAll('""', '"') })
    else if (name !== undefined) tokens.push({ type: 'name', value: name.toUpperCase() })
    else tokens.push({ type: 'symbol', value: symbol })
  }
  return tokens
}

/** Reads plain input: "1,200", "-4" and "15%" are numbers, anything else is text. */
export function parseInput(raw: string): CellValue {
  const trimmed = raw.trim()
  const match = /^(-?(?:\d+|\d{1,3}(?:,\d{3})+)?(?:\.\d+)?)(%?)$/.exec(trimmed)
  if (!match || !/\d/.test(trimmed)) return raw
  return Number(match[1].replaceAll(',', '')) / (match[2] ? 100 : 1)
}

export class SheetCalculator {
  private readonly results = new Map<string, CellValue | FormulaError>()
  private readonly running = new Set<string>()

  constructor(private readonly cells: CellMap) {}

  /** The value to show for a cell. Errors come back as text such as #DIV/0!. */
  display(name: string): CellValue {
    const result = this.resolve(name)
    if (result instanceof FormulaError) return result.message
    // Hide binary rounding noise such as 0.30000000000000004.
    return typeof result === 'number' ? Number(result.toPrecision(12)) : result
  }

  private resolve(name: string): CellValue | FormulaError {
    const known = this.results.get(name)
    if (known !== undefined) return known
    if (this.running.has(name)) return new FormulaError('#CYCLE!')

    const raw = this.cells[name] ?? ''
    let result: CellValue | FormulaError
    if (!raw.startsWith('=')) {
      result = parseInput(raw)
    } else {
      this.running.add(name)
      try {
        result = this.evaluate(raw.slice(1))
        if (typeof result === 'number' && !Number.isFinite(result)) {
          result = new FormulaError('#NUM!')
        }
      } catch (err: unknown) {
        result = err instanceof FormulaError ? err : new FormulaError('#ERROR!')
      } finally {
        this.running.delete(name)
      }
    }
    this.results.set(name, result)
    return result
  }

  private read(name: string): CellValue {
    const result = this.resolve(name)
    if (result instanceof FormulaError) throw result
    return result
  }

  private evaluate(source: string): CellValue {
    const tokens = tokenize(source)
    let position = 0

    const isSymbol = (value: string) => {
      const token = tokens[position]
      return token?.type === 'symbol' && token.value === value
    }
    const accept = (...values: string[]): string | null => {
      const found = values.find(isSymbol)
      if (found === undefined) return null
      position += 1
      return found
    }
    const expect = (value: string) => {
      if (!accept(value)) throw new FormulaError('#ERROR!')
    }
    const toNumber = (value: CellValue): number => {
      if (typeof value === 'number') return value
      if (value.trim() === '') return 0
      throw new FormulaError('#VALUE!')
    }

    const parseArguments = (): number[] => {
      const values: number[] = []
      if (accept(')')) return values
      do {
        const start = tokens[position]
        const colon = tokens[position + 1]
        if (start?.type === 'name' && colon?.type === 'symbol' && colon.value === ':') {
          const end = tokens[position + 2]
          if (end?.type !== 'name') throw new FormulaError('#REF!')
          position += 3
          for (const name of cellsInRange(start.value, end.value)) {
            const value = this.read(name)
            // Like other spreadsheets, ranges skip text and empty cells.
            if (typeof value === 'number') values.push(value)
          }
        } else {
          values.push(toNumber(parseSum()))
        }
      } while (accept(','))
      expect(')')
      return values
    }

    const parsePrimary = (): CellValue => {
      const token = tokens[position]
      position += 1
      if (!token) throw new FormulaError('#ERROR!')
      if (token.type === 'number' || token.type === 'text') return token.value
      if (token.type === 'name') {
        if (accept('(')) {
          const run = Object.hasOwn(FUNCTIONS, token.value) ? FUNCTIONS[token.value] : undefined
          if (!run) throw new FormulaError('#NAME?')
          return run(parseArguments())
        }
        if (!CELL_NAME.test(token.value)) throw new FormulaError('#NAME?')
        return this.read(token.value)
      }
      if (token.value === '(') {
        const value = parseSum()
        expect(')')
        return value
      }
      throw new FormulaError('#ERROR!')
    }

    const parseUnary = (): CellValue => {
      if (accept('-')) return -toNumber(parseUnary())
      if (accept('+')) return toNumber(parseUnary())
      return parsePrimary()
    }

    const parsePower = (): CellValue => {
      const base = parseUnary()
      return accept('^') ? toNumber(base) ** toNumber(parsePower()) : base
    }

    const parseProduct = (): CellValue => {
      let left = parsePower()
      for (let operator = accept('*', '/'); operator; operator = accept('*', '/')) {
        const right = toNumber(parsePower())
        if (operator === '/' && right === 0) throw new FormulaError('#DIV/0!')
        left = operator === '*' ? toNumber(left) * right : toNumber(left) / right
      }
      return left
    }

    const parseSum = (): CellValue => {
      let left = parseProduct()
      for (let operator = accept('+', '-'); operator; operator = accept('+', '-')) {
        const right = toNumber(parseProduct())
        left = operator === '+' ? toNumber(left) + right : toNumber(left) - right
      }
      return left
    }

    const result = parseSum()
    if (position < tokens.length) throw new FormulaError('#ERROR!')
    return result
  }
}

function cellsInRange(start: string, end: string): string[] {
  const from = CELL_NAME.exec(start)
  const to = CELL_NAME.exec(end)
  if (!from || !to) throw new FormulaError('#REF!')
  const [firstColumn, lastColumn] = [from[1].charCodeAt(0), to[1].charCodeAt(0)].sort((a, b) => a - b)
  const [firstRow, lastRow] = [Number(from[2]), Number(to[2])].sort((a, b) => a - b)
  const names: string[] = []
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      names.push(`${String.fromCharCode(column)}${row}`)
    }
  }
  return names
}
