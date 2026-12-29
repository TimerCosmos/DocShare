import { expect, test, type Browser, type Page } from '@playwright/test'
import { createDocument, openFromList, readDocument, shareDocument, signIn, typeAtEnd } from './helpers'

test.use({ viewport: { width: 1500, height: 900 } })

async function openAs(browser: Browser, email: string, id: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage()
  await signIn(page, email)
  await openFromList(page, id)
  return page
}

const people = (page: Page) => page.getByRole('list', { name: 'People here now' })

test('two people see each other, their places and their saved text', async ({ page, browser }) => {
  await signIn(page)
  const id = await createDocument(page, '<p>First line.</p><p>Last line.</p>', 'Together')
  await shareDocument(page, id, 'bob@demo.test', 'editor')
  await openFromList(page, id)
  await expect(people(page)).toHaveCount(0)

  const bob = await openAs(browser, 'bob@demo.test', id)
  await expect(people(page)).toContainText('Bob')
  await expect(people(bob)).toContainText('Alice')
  await expect(page.locator('.peer-caret')).toHaveCount(0)

  await typeAtEnd(bob, ' Bob was here.')
  await expect(page.locator('.tiptap p').last()).toContainText('Last line. Bob was here.')
  await expect(page.locator('.tiptap p').last().locator('.peer-caret')).toHaveAttribute('data-name', 'Bob')

  // Alice continues from Bob's save without a conflict, and Bob's caret keeps its place.
  await page.locator('.tiptap p').first().click()
  await page.waitForTimeout(250)
  await page.keyboard.press('Home')
  await page.keyboard.type('Alice too. ')
  await expect(bob.locator('.tiptap p').first()).toContainText('Alice too. First line.')
  await expect(bob.locator('.tiptap p').first().locator('.peer-caret')).toHaveAttribute('data-name', 'Alice')
  await bob.keyboard.type(' Still here.')
  await expect(page.locator('.tiptap p').last()).toContainText('Bob was here. Still here.')
  await expect(page.getByRole('alert')).toHaveCount(0)

  // Receiving changes is not an edit: undo removes only what this user typed.
  await page.keyboard.press('Control+z')
  await expect
    .poll(async () => (await readDocument(page, id)).content_html)
    .toBe('<p>First line.</p><p>Last line. Bob was here. Still here.</p>')

  // The saved document never contains the names or carets.
  await bob.getByRole('link', { name: '← Home' }).click()
  await expect(people(page)).toHaveCount(0)
  await expect(page.locator('.peer-caret')).toHaveCount(0)
})

test('text typed during someone else’s save is kept and reported as a conflict', async ({
  page,
  browser,
}) => {
  await signIn(page)
  const id = await createDocument(page, '<p>Start.</p>', 'Clash')
  await shareDocument(page, id, 'bob@demo.test', 'editor')
  await openFromList(page, id)
  const bob = await openAs(browser, 'bob@demo.test', id)
  await expect(people(page)).toContainText('Bob')

  await page.route('**/api/documents/*', async (route) => {
    if (route.request().method() === 'PATCH') await new Promise((done) => setTimeout(done, 2500))
    await route.continue()
  })
  await typeAtEnd(page, ' Mine.')
  await typeAtEnd(bob, ' Theirs.')
  await expect(page.getByRole('alert')).toContainText('changed elsewhere')
  await expect(page.locator('.tiptap')).toContainText('Start. Mine.')
  expect((await readDocument(page, id)).content_html).toBe('<p>Start. Theirs.</p>')
})

test('a sheet shows the other person’s cell, and closing the tab removes them', async ({
  page,
  browser,
}) => {
  await signIn(page)
  await page.locator('a', { hasText: 'Team budget' }).first().click()
  const bob = await (await browser.newContext()).newPage()
  await signIn(bob, 'bob@demo.test')
  await bob.locator('a', { hasText: 'Team budget' }).first().click()

  await bob.locator('[data-cell="C4"]').click()
  await expect(page.locator('[data-cell="C4"]')).toContainText('Bob')
  await bob.keyboard.type('700')
  await bob.keyboard.press('Enter')
  await expect(page.locator('[data-cell="C4"]')).toHaveText('700')
  await expect(page.locator('[data-cell="C5"]')).toContainText('Bob')

  await bob.context().close()
  await expect(people(page)).toHaveCount(0)
})

test('a commenter keeps their selection while someone else types', async ({ page, browser }) => {
  await signIn(page)
  const id = await createDocument(page, '<p>Pick these words.</p><p>End.</p>', 'Steady')
  await shareDocument(page, id, 'bob@demo.test', 'commenter')
  await openFromList(page, id)
  const bob = await openAs(browser, 'bob@demo.test', id)
  await bob.locator('.tiptap p').first().selectText()
  await expect(bob.getByRole('button', { name: 'Comment', exact: true })).toBeVisible()
  await typeAtEnd(page, ' More')
  await expect(bob.locator('.tiptap')).toContainText('End. More')
  await expect(bob.locator('.peer-caret')).toHaveCount(1)
  await bob.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(bob.locator('.comment-highlight')).toHaveText('Pick these words.')
})

test('text arrives while the other person is still typing, without moving this caret', async ({
  page,
  browser,
}) => {
  await signIn(page)
  const id = await createDocument(page, '<p>Same line.</p>', 'Follow')
  await shareDocument(page, id, 'bob@demo.test', 'editor')
  await openFromList(page, id)
  const bob = await openAs(browser, 'bob@demo.test', id)

  // Both carets are at the very end of the text.
  await typeAtEnd(bob, '!')
  await expect(page.locator('.tiptap')).toContainText('Same line.!')
  await page.locator('.tiptap').click()
  await page.waitForTimeout(250)
  await page.keyboard.press('Control+End')

  let isTyping = true
  const typing = page.keyboard
    .type(' This goes on and on without any pause at all, for quite a while.', { delay: 90 })
    .then(() => {
      isTyping = false
    })
  await expect(bob.locator('.tiptap')).toContainText('This goes on', { timeout: 4000 })
  expect(isTyping).toBe(true)
  await typing
  await page.keyboard.press('Enter')
  await page.keyboard.type('Next line.')
  await expect(bob.locator('.tiptap')).toContainText('Next line.')
  await expect(page.locator('.tiptap p').first().locator('.peer-caret')).toHaveCount(1)

  await bob.keyboard.type('[Bob]')
  await expect(page.locator('.tiptap p').first()).toContainText('Same line.![Bob] This goes on')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('someone working alone is saved once typing pauses, not continuously', async ({ page }) => {
  await signIn(page)
  const id = await createDocument(page, '<p>Alone.</p>', 'Alone')
  await openFromList(page, id)
  let saves = 0
  page.on('request', (request) => {
    if (request.method() === 'PATCH') saves += 1
  })
  await page.locator('.tiptap').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' Forty letters typed without any pausing.', { delay: 90 })
  expect(saves).toBe(0)
  await expect
    .poll(async () => (await readDocument(page, id)).content_html)
    .toContain('without any pausing.')
  expect(saves).toBe(1)
})
