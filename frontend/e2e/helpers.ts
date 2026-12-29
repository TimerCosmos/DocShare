import { expect, type Page } from '@playwright/test'

export interface SavedDocument {
  id: string
  title: string
  version: number
  content_html: string
  sheet_data: { rows: number; cells: Record<string, string> }
}

export async function signIn(page: Page, email = 'alice@demo.test'): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email)
  await page.locator('#auth-password').fill('DemoPass123')
  await page.locator('form button[type=submit]').click()
  await expect(page).toHaveURL('/')
}

async function csrfHeaders(page: Page): Promise<Record<string, string>> {
  const cookie = (await page.context().cookies()).find((item) => item.name === 'docshare_csrf')
  return { 'X-CSRF-Token': cookie?.value ?? '' }
}

export async function createDocument(
  page: Page,
  contentHtml: string,
  title = 'E2E document',
): Promise<string> {
  const response = await page.request.post('/api/documents', {
    headers: await csrfHeaders(page),
    data: { title, content_html: contentHtml },
  })
  return ((await response.json()) as SavedDocument).id
}

export async function shareDocument(
  page: Page,
  id: string,
  email: string,
  role: string,
): Promise<void> {
  const response = await page.request.post(`/api/documents/${id}/shares`, {
    headers: await csrfHeaders(page),
    data: { email, role },
  })
  expect(response.ok()).toBe(true)
}

export async function readDocument(page: Page, id: string): Promise<SavedDocument> {
  return (await page.request.get(`/api/documents/${id}`)).json() as Promise<SavedDocument>
}

/** Opens a document from the list so the browser Back button returns to it. */
export async function openFromList(page: Page, id: string): Promise<void> {
  await page.goto('/')
  await page.locator(`a[href="/documents/${id}"]`).first().click()
  await expect(page.locator('.tiptap')).toBeVisible()
}

export async function typeAtEnd(page: Page, text: string): Promise<void> {
  await page.locator('.tiptap').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(text)
}
