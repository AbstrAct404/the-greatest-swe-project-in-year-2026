// Automated WCAG checks (axe-core) on each main screen of the app. They
// catch missing labels, bad ARIA, broken lists and the like; color contrast
// and real keyboard use still need checking by hand in a browser.
import axe from 'axe-core'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { geocode, getHealth, getPark, listParks, nearParks, parksAt, searchParks } from './api.js'
import { addFavorite } from './favorites.js'
import App from './App.jsx'

vi.mock('./api.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getHealth: vi.fn(), listParks: vi.fn(), searchParks: vi.fn(), getPark: vi.fn(),
  nearParks: vi.fn(), parksAt: vi.fn(), geocode: vi.fn(),
}))

// Leaflet needs real layout, so stand in a simple labelled box for the map.
vi.mock('./components/ParkMap.jsx', () => ({
  default: ({ name }) => <div role="img" aria-label={`Map of ${name}`} />,
}))

const CENTRAL = { _id: 'M010', name: 'Central Park', borough: 'M', type: 'Flagship Park', acres: 840.01 }
const BRYANT = { _id: 'M008', name: 'Bryant Park', borough: 'M', type: 'Neighborhood Park', acres: 9.6 }

// jsdom has no layout or colors, so contrast is checked in the browser instead.
async function violations(container = document.body) {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
  return result.violations.map((violation) => ({
    id: violation.id,
    help: violation.help,
    nodes: violation.nodes.map((node) => node.target.join(' ')),
  }))
}

beforeEach(() => {
  // The app keeps its search and open park in the URL; start each test clean.
  window.history.replaceState(null, '', '/')
  vi.mocked(getHealth).mockResolvedValue({ status: 'ok', database: 'up' })
  vi.mocked(listParks).mockResolvedValue({ parks: [CENTRAL, BRYANT], total: 2, page: 1, per_page: 50 })
  vi.mocked(searchParks).mockResolvedValue({ parks: [CENTRAL], total: 1, page: 1, per_page: 50 })
  vi.mocked(getPark).mockResolvedValue({ ...CENTRAL, address: '1000 5 AVENUE', zipcode: '10028' })
  vi.mocked(nearParks).mockResolvedValue([{ ...BRYANT, distance: 394 }])
  vi.mocked(parksAt).mockResolvedValue([])
  vi.mocked(geocode).mockResolvedValue({ lat: 40.7562, lng: -73.98653, label: 'Times Square' })
})

describe('accessibility', () => {
  it('has no violations on the park list', async () => {
    render(<App />)
    await screen.findByRole('heading', { name: 'Bryant Park' })
    expect(await violations()).toEqual([])
  })

  it('has no violations with saved parks and an open dropdown', async () => {
    addFavorite(CENTRAL)
    render(<App />)
    await screen.findByRole('heading', { name: 'Bryant Park' })
    fireEvent.click(screen.getByRole('combobox', { name: 'Borough' }))
    expect(await violations()).toEqual([])
  })

  it('has no violations on nearby results', async () => {
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Address or place' }), {
      target: { value: 'Times Square' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Find parks' }))
    await screen.findByText(/within 1 km of Times Square/)
    expect(await violations()).toEqual([])
  })

  it('has no violations on search results', async () => {
    render(<App />)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search parks' }), {
      target: { value: 'central' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    await screen.findByText('Page 1 of 1')
    expect(await violations()).toEqual([])
  })

  it('has no violations when the API is down', async () => {
    vi.mocked(getHealth).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(listParks).mockRejectedValue(new TypeError('Failed to fetch'))
    render(<App />)
    await screen.findByRole('button', { name: 'Try again' })
    expect(await violations()).toEqual([])
  })

  it('has no violations for a saved park that no longer exists', async () => {
    addFavorite({ _id: 'GONE', name: 'Old Park', borough: 'M' })
    vi.mocked(getPark).mockRejectedValue(Object.assign(new Error('missing'), { status: 404 }))
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'View details for Old Park' }))
    await screen.findByRole('button', { name: 'Remove from saved parks' })
    expect(await violations()).toEqual([])
  })

  it('has no violations on park details', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'View details for Central Park' }))
    await screen.findByText('1000 5 AVENUE')
    expect(await violations()).toEqual([])
  })
})
