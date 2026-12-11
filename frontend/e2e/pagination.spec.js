import { expect, test } from '@playwright/test'
import { PARKS, useFakeApi } from './fakeApi.js'
import { FAKE_API_URL } from '../playwright.config.js'

test('jumps between pages, rejects invalid input and restores browser history', async ({ page }) => {
  await useFakeApi(page)
  await page.route(`${FAKE_API_URL}/parks?**`, async (route) => {
    const current = Number(new URL(route.request().url()).searchParams.get('page') || 1)
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ parks: [PARKS[0]], total: 150, page: current, per_page: 50 }),
    })
  })
  await page.goto('/')
  const pagination = page.getByRole('navigation', { name: 'Parks pagination' })
  await expect(pagination.getByText('Page 1 of 3')).toBeVisible()
  const input = pagination.getByRole('textbox', { name: 'Go to page' })
  await input.fill('99')
  await input.press('Enter')
  await expect(pagination.getByRole('alert')).toContainText('from 1 to 3')
  await input.fill('2')
  await input.press('Enter')
  await expect(pagination.getByText('Page 2 of 3')).toBeVisible()
  await expect(page).toHaveURL(/[?&]page=2/)
  await pagination.getByRole('button', { name: 'Last', exact: true }).click()
  await expect(pagination.getByText('Page 3 of 3')).toBeVisible()
  await page.goBack()
  await expect(pagination.getByText('Page 2 of 3')).toBeVisible()
  await expect(input).toHaveValue('2')
  await pagination.getByRole('button', { name: 'First', exact: true }).click()
  await expect(pagination.getByText('Page 1 of 3')).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBe(0)
})
