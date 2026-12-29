import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { createDocument, openFromList, shareDocument, signIn } from './helpers'

test('Markdown export keeps headings, marks and lists', async ({ page }) => {
  await signIn(page)
  const id = await createDocument(
    page,
    '<h2>Plan</h2><p><strong>Bold </strong>and <strong>mixed <em>both</em></strong>, 2 * 3</p>' +
      '<ul><li><p>one</p><ul><li><p>nested</p></li></ul></li></ul><ol><li><p>first</p></li></ol>',
    'Q1: plan',
  )
  await openFromList(page, id)
  await page.getByRole('button', { name: 'Export document' }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Markdown' }).click()
  const download = await downloading

  expect(download.suggestedFilename()).toBe('Q1 plan.md')
  expect(await readFile(await download.path(), 'utf8')).toBe(
    '## Plan\n\n**Bold** and **mixed *both***, 2 \\* 3\n\n- one\n\n    - nested\n\n1. first\n',
  )
})

test('a viewer sees a read-only document without editing or sharing controls', async ({
  page,
  browser,
}) => {
  await signIn(page)
  const id = await createDocument(page, '<p>For your eyes only</p>', 'Read only')
  await shareDocument(page, id, 'carol@demo.test', 'viewer')

  const carol = await (await browser.newContext()).newPage()
  await signIn(carol, 'carol@demo.test')
  await expect(carol.getByRole('listitem').filter({ hasText: 'Read only' })).toContainText(
    'View only',
  )
  await openFromList(carol, id)
  await expect(carol.locator('.tiptap')).toHaveAttribute('contenteditable', 'false')
  await expect(carol.getByRole('button', { name: 'Share' })).toHaveCount(0)
  await expect(carol.getByRole('button', { name: 'Export document' })).toBeVisible()
})

test('the theme follows the system until the user picks one', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await signIn(page)
  const root = page.locator('html')
  await expect(root).toHaveClass(/dark/)
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root).not.toHaveClass(/dark/)

  await page.getByRole('button', { name: 'Dark theme' }).click()
  await page.reload()
  await expect(root).toHaveClass(/dark/)
})
