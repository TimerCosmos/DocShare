import { expect, test } from '@playwright/test'
import { createDocument, openFromList, readDocument, signIn, typeAtEnd } from './helpers'

test.beforeEach(async ({ page }) => signIn(page))

test('a failed save keeps the user on the page instead of dropping the edit', async ({ page }) => {
  const id = await createDocument(page, '<p>start</p>')
  await openFromList(page, id)
  await page.route(`**/api/documents/${id}`, (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  )
  await typeAtEnd(page, ' unsaved words')

  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible()
  await page.getByRole('button', { name: 'Stay on page' }).click()
  await expect(page.locator('.tiptap')).toContainText('unsaved words')

  await page.unroute(`**/api/documents/${id}`)
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  expect((await readDocument(page, id)).content_html).toContain('unsaved words')
})

test('browser Back saves the last edit of a document over 64 KB', async ({ page }) => {
  const id = await createDocument(page, `<p>${'word '.repeat(16_000)}</p>`)
  await openFromList(page, id)
  await typeAtEnd(page, 'LASTEDIT')
  await page.goBack()
  await expect(page).toHaveURL('/')
  expect((await readDocument(page, id)).content_html).toContain('LASTEDIT')
})

test('choosing to stay after a tab-close warning does not cause a false conflict', async ({ page }) => {
  const id = await createDocument(page, '<p>start</p>')
  await openFromList(page, id)
  page.on('dialog', (dialog) => void dialog.dismiss())
  await typeAtEnd(page, ' one')
  await page.evaluate(() => window.location.assign('/login'))
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()

  await typeAtEnd(page, ' two')
  await expect
    .poll(async () => (await readDocument(page, id)).content_html)
    .toContain('one two')
  await expect(page.getByText('This document changed elsewhere')).toHaveCount(0)
})
