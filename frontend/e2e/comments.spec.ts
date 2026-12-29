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
  // A click compares with the version before it.
  await page.getByRole('button', { name: /current/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('del')).toHaveText(['Original', 'words'])
  await expect(dialog.locator('ins')).toHaveText(['Something', 'else'])
  await dialog.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: /^Actions for/ }).last().click()
  await page.getByRole('menuitem', { name: 'View full version' }).click()
  await expect(dialog.locator('.tiptap')).toHaveText('Original words')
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
  const cell = page.locator('[data-cell="A2"]')
  await expect(cell.getByLabel('Has a comment')).toBeVisible()

  await page.getByRole('button', { name: 'Comments (1)' }).click()
  await page.getByRole('button', { name: 'Suggest', exact: true }).click()
  await page.getByLabel('Change it to').fill('Rent and water')
  await page.getByRole('button', { name: 'Send suggestion' }).click()
  await expect(cell.getByLabel('Has a suggestion')).toBeVisible()

  await page.locator('[data-cell="D9"]').hover()
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await cell.hover()
  await expect(page.getByRole('tooltip')).toHaveText(
    'CommentsAlice: Includes water?SuggestionsAlice: Rent → Rent and water ',
  )
})

test('lines made with Shift+Enter keep their own comments and headings', async ({ page }) => {
  await signIn(page)
  const id = await createDocument(page, '<p>One<br>Two<br>Three</p><p>Other</p>', 'Lines')
  await openFromList(page, id)
  await selectWord(page, 'Two')
  await page.getByRole('button', { name: 'Comment', exact: true }).click()
  await page.getByRole('textbox', { name: 'Comment' }).fill('About two')
  await page.getByRole('button', { name: 'Send' }).click()

  const heightOf = async (text: string) =>
    page.evaluate((word) => {
      const walker = document.createTreeWalker(
        document.querySelector('.tiptap') as Element,
        NodeFilter.SHOW_TEXT,
      )
      while (walker.nextNode()) {
        if (walker.currentNode.textContent === word) {
          const range = document.createRange()
          range.selectNode(walker.currentNode)
          return range.getBoundingClientRect().top
        }
      }
      return -1
    }, text)
  const avatar = page.locator('.comment-avatar')
  const avatarTop = (await avatar.boundingBox())?.y ?? 0
  expect(Math.abs(avatarTop - (await heightOf('Two')))).toBeLessThan(12)

  await avatar.hover()
  await expect(page.getByRole('tooltip')).toContainText('About two')

  await selectWord(page, 'Two')
  await page.getByRole('button', { name: 'Heading 2' }).click()
  await expect
    .poll(async () => (await readDocument(page, id)).content_html)
    .toBe('<p>One</p><h2>Two</h2><p>Three</p><p>Other</p>')
  await expect(page.locator('h2 .comment-avatar')).toBeVisible()
})
