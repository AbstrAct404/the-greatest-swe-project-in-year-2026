import { expect, test } from '@playwright/test'
import { useFakeApi } from './fakeApi.js'

// The main things a visitor does, end to end in a real browser. Each one
// runs at desktop and phone size (see playwright.config.js).

let apiCalls

test.beforeEach(async ({ page }) => {
  apiCalls = await useFakeApi(page)
  await page.goto('/')
})

test('lists parks once connected to the API', async ({ page }) => {
  await expect(page.getByText(/Connected to API at/)).toBeVisible()
  await expect(page.getByText('3 parks found')).toBeVisible()
  const names = page.locator('.park-list h3')
  await expect(names).toHaveText(['Bryant Park', 'Central Park', 'Prospect Park'])
})

test('searches parks by name and keeps the search in the URL', async ({ page }) => {
  await page.getByRole('searchbox', { name: 'Search parks' }).fill('central')
  await page.getByRole('button', { name: 'Search', exact: true }).click()

  await expect(page.locator('.park-list h3')).toHaveText(['Central Park'])
  await expect(page).toHaveURL(/[?&]q=central/)
  expect(apiCalls).toContainEqual(expect.stringMatching(/^\/parks\/search\?text=central/))

  // A reload (or a shared link) brings back the same search.
  await page.reload()
  await expect(page.getByRole('searchbox', { name: 'Search parks' })).toHaveValue('central')
  await expect(page.locator('.park-list h3')).toHaveText(['Central Park'])
})

test('filters by borough on the server', async ({ page }) => {
  await page.getByRole('combobox', { name: 'Borough' }).click()
  await page.getByRole('option', { name: 'Brooklyn', exact: true }).click()

  await expect(page.locator('.park-list h3')).toHaveText(['Prospect Park'])
  expect(apiCalls).toContainEqual(expect.stringMatching(/^\/parks\?borough=B/))
})

test('opens a park with its map and goes back to the list', async ({ page }) => {
  await page.getByRole('button', { name: 'View details for Central Park' }).click()

  await expect(page.getByRole('heading', { name: 'Central Park', level: 2 })).toBeVisible()
  await expect(page.locator('.park-detail dd', { hasText: '1000 5 AVENUE' })).toBeVisible()
  await expect(page.locator('.park-map .leaflet-interactive')).toHaveCount(1)
  await expect(page).toHaveTitle('Central Park · NYC Parks')
  await expect(page).toHaveURL(/[?&]park=M010/)

  await page.getByRole('button', { name: /Back to parks/ }).click()
  await expect(page.getByText('3 parks found')).toBeVisible()
  await expect(page).toHaveTitle('NYC Parks')
})

test('finds parks near an address', async ({ page }) => {
  await page.getByRole('textbox', { name: 'Address or place' }).fill('Times Square')
  await page.getByRole('button', { name: 'Find parks' }).click()

  await expect(page.getByText(/Parks within 1 km of TIMES SQUARE/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Bryant Park', exact: true })).toBeVisible()
  await expect(page.getByText('394 m')).toBeVisible()
})

test('remembers saved parks after a reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Save Prospect Park' }).click()
  const saved = page.getByRole('region', { name: 'Saved parks (1)' })
  await expect(saved.getByRole('heading', { name: 'Prospect Park' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('region', { name: 'Saved parks (1)' })
    .getByRole('heading', { name: 'Prospect Park' })).toBeVisible()
})

test('lets keyboard users skip straight to the park list', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Phones have no Tab key.')
  await expect(page.getByText('3 parks found')).toBeVisible()

  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to park list' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()

  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Parks', exact: true })).toBeFocused()
})

test('fits the screen without sideways scrolling', async ({ page }) => {
  await expect(page.getByText('3 parks found')).toBeVisible()
  const overflow = await page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth))
  expect(overflow).toBe(0)
})
