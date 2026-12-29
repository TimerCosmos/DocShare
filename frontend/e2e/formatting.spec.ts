import { expect, test } from '@playwright/test'
import { createDocument, openFromList, readDocument, signIn } from './helpers'

test('fonts, sizes, colors and list styles are saved and shown again', async ({ page }) => {
  await signIn(page)
  const id = await createDocument(page, '<p>Styled text</p>')
  await openFromList(page, id)
  await page.locator('.tiptap').click()
  await page.keyboard.press('Control+a')

  const pick = async (menu: string, item: string) => {
    await page.getByRole('button', { name: menu, exact: true }).click()
    await page.getByRole('menuitem', { name: item, exact: true }).click()
  }
  await pick('Font', 'Georgia')
  await pick('Text size', '24')
  await pick('Text color', 'Blue')
  await pick('Highlight color', 'Yellow')
  await pick('List style', '▪ Square')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await expect
    .poll(async () => (await readDocument(page, id)).content_html)
    .toContain('data-list-style="square"')

  await page.reload()
  const text = page.locator('.tiptap span')
  await expect(text).toHaveCSS('font-family', 'Georgia, serif')
  await expect(text).toHaveCSS('font-size', '24px')
  await expect(text).toHaveCSS('color', 'rgb(63, 130, 214)')
  await expect(text).toHaveCSS('background-color', 'rgba(250, 204, 21, 0.4)')
  await expect(page.locator('.tiptap ul')).toHaveCSS('list-style-type', 'square')
})

test('a file that is not a font is refused with a message', async ({ page }) => {
  await signIn(page)
  await openFromList(page, await createDocument(page, '<p>Text</p>'))
  await page.getByLabel('Upload a font file').setInputFiles({
    name: 'fake.ttf',
    mimeType: 'font/ttf',
    buffer: Buffer.from('not a font'),
  })
  await expect(page.getByRole('alert')).toContainText('This is not a font file')
})
