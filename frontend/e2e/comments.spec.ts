import { expect, test, type Page } from '@playwright/test'
import { createDocument, openFromList, readDocument, shareDocument, signIn } from './helpers'

test.use({ viewport: { width: 1500, height: 900 } })

async function selectWord(page: Page, word: string) {
  await page.evaluate((text) => {
    const walker = document.createTreeWalker(
      document.querySelector('.tiptap') as Element,
      NodeFilter.SHOW_TEXT,
    )
    while (walker.nextNode()) {
      const start = walker.currentNode.textContent?.indexOf(text) ?? -1
      if (start >= 0) {
        document
          .getSelection()
          ?.setBaseAndExtent(walker.currentNode, start, walker.currentNode, start + text.length)
        return
      }
    }
  }, word)
}

test('a commenter comments and suggests, and the owner sees it live and accepts', async ({
  page,
  browser,
}) => {
  await signIn(page)
  const id = await createDocument(
    page,
    '<p>First line.</p><p>We need <strong>fifty</strong> teams.</p>',
    'Plan',
  )
  await shareDocument(page, id, 'bob@demo.test', 'commenter')
  await openFromList(page, id)

  const bob = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage()
  await signIn(bob, 'bob@demo.test')
  await openFromList(bob, id)
  await expect(bob.locator('.tiptap')).toHaveAttribute('contenteditable', 'false')

  // The panel starts closed. Selecting text offers to comment on it.
  await expect(bob.getByRole('tab', { name: 'Comments' })).toHaveCount(0)
  await selectWord(bob, 'teams')
  await bob.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(bob.locator('.comment-highlight')).toHaveText('teams')
  await bob.getByRole('textbox', { name: 'Comment' }).fill('Is support ready?')
  await expect(bob.locator('.comment-highlight')).toHaveText('teams')
  await bob.getByRole('button', { name: 'Send' }).click()

  // Then it closes again, leaving only the author's picture after the paragraph.
  await expect(bob.getByRole('tab', { name: 'Comments' })).toHaveCount(0)
  await expect(bob.locator('.comment-highlight')).toHaveCount(0)
  await expect(bob.locator('.tiptap p').last().locator('.comment-avatar')).toHaveText('B')

  await selectWord(bob, 'fifty')
  await bob.getByRole('button', { name: 'Suggest', exact: true }).click()
  await bob.getByRole('button', { name: 'Send suggestion' }).click()
  await expect(bob.getByRole('alert')).toContainText('still the same as the original')
  await bob.getByLabel('Change it to').fill('twenty')
  await bob.getByRole('button', { name: 'Send suggestion' }).click()

  // Alice did nothing: both arrive live. The picture opens the comment.
  await expect(page.getByRole('button', { name: 'Comments (2)' })).toBeVisible()
  await selectWord(page, 'First')
  await page.locator('.comment-avatar').click()
  // With several comments by one person, the picture opens the newest.
  await expect(page.locator('.comment-highlight')).toHaveText('fifty')
  await page.getByText('Is support ready?').click()
  await expect(page.locator('.comment-highlight')).toHaveText('teams')

  // Edits before the marked text move the mark along with it.
  await page.locator('.tiptap p').first().click()
  // For 200 ms after focus, ProseMirror undoes a jump to the document start (a browser quirk).
  await page.waitForTimeout(250)
  await page.keyboard.press('Home')
  await page.keyboard.type('New: ')
  await page.getByRole('button', { name: 'Accept' }).click()
  await expect
    .poll(async () => (await readDocument(page, id)).content_html)
    .toBe('<p>New: First line.</p><p>We need <strong>twenty</strong> teams.</p>')

  await expect(page.getByRole('button', { name: 'Accept' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Reply' }).click()
  await page.getByLabel('Reply').fill('Yes, from Monday')
  await page.getByRole('button', { name: 'Send reply' }).click()
  await bob.getByRole('button', { name: 'Comments (1)' }).click()
  await expect(bob.getByText('Yes, from Monday')).toBeVisible()
  await page.getByRole('button', { name: 'Resolve' }).click()
  await expect(page.locator('.comment-avatar')).toHaveCount(0)
  await expect(bob.locator('.comment-avatar')).toHaveCount(0)
})

test('an old version can be previewed and restored', async ({ page }) => {
  await signIn(page)
  const id = await createDocument(page, '<p>Original words</p>', 'Restorable')
  await openFromList(page, id)
  await page.locator('.tiptap').click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('Something else')
  await expect
    .poll(async () => (await readDocument(page, id)).content_html)
    .toBe('<p>Something else</p>')

  await page.getByRole('button', { name: 'Comments', exact: true }).click()
  await page.getByRole('tab', { name: 'History' }).click()
  await page.getByRole('tabpanel').getByRole('button').last().click()
  await expect(page.getByRole('dialog')).toContainText('Original words')
  await page.getByRole('button', { name: 'Restore this version' }).click()
  await expect(page.locator('.doc-editor .tiptap').first()).toHaveText('Original words')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Editing goes on from the restored version without a conflict.
  await page.locator('.tiptap').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('!')
  await expect
    .poll(async () => (await readDocument(page, id)).content_html)
    .toBe('<p>Original words!</p>')
})

test('a comment on a sheet cell marks the cell', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: /^Budget/ }).click()
  await page.locator('[data-cell="A2"]').click()
  await page.getByRole('button', { name: 'Comments' }).click()
  await page.getByRole('textbox', { name: 'Comment' }).fill('Includes water?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.locator('[data-cell="A2"]').getByTitle('Has a comment')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Comments (1)' })).toBeVisible()
})
