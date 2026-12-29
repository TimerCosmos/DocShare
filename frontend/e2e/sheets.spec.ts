import { expect, test, type Page } from '@playwright/test'
import { SheetCalculator } from '../src/lib/formulas'
import { parseClipboard, toCsv } from '../src/lib/sheet'
import { readDocument, signIn } from './helpers'

test('formulas calculate values and report errors', () => {
  const calculator = new SheetCalculator({
    A1: '10',
    A2: '1,200.50',
    A3: 'text',
    A4: '15%',
    B1: '=SUM(A1:A4)',
    B2: '=average(A1, A2) * 2',
    B3: '=2+3*4^2/(1-3)',
    B4: '=0.1+0.2',
    C1: '=A1/0',
    C2: '=C3',
    C3: '=C2+1',
    C4: '=A3+1',
    C5: '=constructor(1)',
    C6: '=1+',
    C7: '=AA1',
    C8: '=C1',
    D1: '=A3',
    D2: '=E1+1',
  })
  const expected = {
    B1: 1210.65,
    B2: 1210.5,
    B3: -22,
    B4: 0.3,
    C1: '#DIV/0!',
    C2: '#CYCLE!',
    C4: '#VALUE!',
    C5: '#NAME?',
    C6: '#ERROR!',
    C7: '#NAME?',
    C8: '#DIV/0!',
    D1: 'text',
    D2: 1,
  }
  for (const [name, value] of Object.entries(expected)) {
    expect(calculator.display(name), name).toBe(value)
  }
})

test('clipboard and CSV text keep quotes, commas and negative numbers', () => {
  expect(parseClipboard('a\t"line 1\nline ""2"""\r\n\t4\n')).toEqual([
    ['a', 'line 1\nline "2"'],
    ['', '4'],
  ])
  const cells = { A1: 'Food, drink', B1: '-5', A2: '@home', B2: '=B1*2' }
  expect(toCsv({ rows: 50, cells })).toBe('"Food, drink",-5\r\n\'@home,-10\r\n')
})

function cell(page: Page, name: string) {
  return page.locator(`[data-cell="${name}"]`)
}

test('a sheet can be filled in, calculated, undone and reopened', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: /^Sheets/ }).click()
  await page.getByRole('button', { name: /^Blank sheet/ }).click()
  await cell(page, 'A1').click()
  await page.keyboard.type('12')
  await page.keyboard.press('Enter')
  await page.keyboard.type('30')
  await page.keyboard.press('Enter')
  await page.keyboard.type('=SUM(A1:A2)')
  await page.keyboard.press('Tab')
  await expect(cell(page, 'A3')).toHaveText('42')
  await expect(cell(page, 'B3')).toHaveAttribute('aria-selected', 'true')

  await page.getByLabel('Cell contents').fill('note')
  await page.keyboard.press('Enter')
  await expect(cell(page, 'B3')).toHaveText('note')

  await cell(page, 'A1').dblclick()
  await page.keyboard.press('End')
  await page.keyboard.type('0')
  await cell(page, 'C1').click()
  await expect(cell(page, 'A3')).toHaveText('150')
  await page.keyboard.press('Control+z')
  await expect(cell(page, 'A3')).toHaveText('42')

  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  const id = page.url().split('/').at(-1) as string
  expect((await readDocument(page, id)).sheet_data.cells).toEqual({
    A1: '12',
    A2: '30',
    A3: '=SUM(A1:A2)',
    B3: 'note',
  })
  await page.reload()
  await expect(cell(page, 'A3')).toHaveText('42')

  await page.getByRole('link', { name: '← Home' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Untitled sheet' })).toContainText('42')
})

test('the import button turns a CSV file into a sheet', async ({ page }) => {
  await signIn(page)
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import a file' }).click()
  await (await choosing).setFiles({
    name: 'costs.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Item,Cost\nRent,1200\nFood,300\nTotal,=SUM(B2:B3)\n'),
  })
  await expect(cell(page, 'B4')).toHaveText('1500')
})
