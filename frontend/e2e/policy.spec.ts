import { expect, test } from '@playwright/test'
import { createDocument, openFromList, signIn } from './helpers'

test('the content policy blocks nothing that the app itself uses', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content.Security.Policy/i.test(message.text())) {
      problems.push(message.text())
    }
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await signIn(page)
  await expect(page.locator('html')).toHaveClass(/dark/)
  const id = await createDocument(
    page,
    '<p><span style="color: rgb(255, 0, 0); font-size: 24px">Styled</span></p>',
  )
  await openFromList(page, id)
  await expect(page.locator('.tiptap span').first()).toHaveCSS('color', 'rgb(255, 0, 0)')
  await page.goto('/')
  await page.locator('a', { hasText: 'Team budget' }).first().click()
  await expect(page.locator('[data-cell="A2"]')).toHaveText('Hosting')
  expect(problems).toEqual([])
})
