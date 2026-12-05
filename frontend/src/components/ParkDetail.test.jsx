import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getPark } from '../api.js'
import { addFavorite, getFavorites } from '../favorites.js'
import ParkDetail from './ParkDetail.jsx'

vi.mock('../api.js', () => ({ getPark: vi.fn() }))
// The map has its own tests; here we only check what it is given.
vi.mock('./NearbyParks.jsx', () => ({
  default: ({ park, onSelect }) => (
    <button type="button" onClick={() => onSelect('M053')}>
      {`Parks near ${park.name}`}
    </button>
  ),
}))
vi.mock('./ParkMap.jsx', () => ({
  default: ({ geometry, name }) => (
    <div data-testid="park-map" data-geometry={JSON.stringify(geometry)}>
      {`Map of ${name}`}
    </div>
  ),
}))

beforeEach(() => {
  vi.mocked(getPark).mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

it.each([true, false])('reports whether copying the current park link succeeded (%s)', async (success) => {
  const writeText = success ? vi.fn().mockResolvedValue() : vi.fn().mockRejectedValue(new Error('Denied'))
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  window.history.replaceState(null, '', '/?park=M010')
  vi.mocked(getPark).mockResolvedValue({ _id: 'M010', name: 'Central Park' })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)

  fireEvent.click(await screen.findByRole('button', { name: 'Copy park link' }))

  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?park=M010`)
  expect(await screen.findByText(success
    ? 'Park link copied.'
    : 'Could not copy the link. Copy it from your address bar.')).toBeInTheDocument()
})

it('shows the full details of a park', async () => {
  vi.mocked(getPark).mockResolvedValue({
    _id: 'M010', name: 'Central Park', type: 'Flagship Park', borough: 'M',
    acres: 840.01, address: '1000 5 AVENUE', zipcode: '10023, 10024, 10025',
    waterfront: false,
  })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  expect(screen.getByText('Loading park…')).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'Central Park' })).toBeInTheDocument()
  expect(screen.getByText('Manhattan')).toBeInTheDocument()
  expect(screen.getByText('840.01 acres')).toBeInTheDocument()
  expect(screen.getByText('1000 5 AVENUE')).toBeInTheDocument()
  expect(screen.getByText('10023, 10024, 10025')).toBeInTheDocument()
  expect(screen.getByText('No')).toBeInTheDocument()
  expect(getPark).toHaveBeenCalledWith('M010')
})

it('fills in missing address details', async () => {
  vi.mocked(getPark).mockResolvedValue({
    _id: 'R015', name: 'Walker Park', type: 'Recreational Field/Courts',
    borough: 'R', acres: 5.278, waterfront: true,
  })
  render(<ParkDetail parkId="R015" onBack={() => {}} />)
  await screen.findByRole('heading', { name: 'Walker Park' })
  expect(screen.getAllByText('Not listed')).toHaveLength(2)
  expect(screen.getByText('Yes')).toBeInTheDocument()
})

it('labels missing type, size, and waterfront information instead of guessing', async () => {
  vi.mocked(getPark).mockResolvedValue({
    _id: 'M010', name: 'Central Park', borough: 'M',
    type: null, acres: null, waterfront: null,
  })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  await screen.findByRole('heading', { name: 'Central Park' })
  for (const field of ['Type', 'Size', 'Waterfront']) {
    expect(screen.getByText(field).nextElementSibling).toHaveTextContent('Not listed')
  }
  expect(screen.queryByText('No')).not.toBeInTheDocument()
})

it('keeps zero acreage and a confirmed non-waterfront value', async () => {
  vi.mocked(getPark).mockResolvedValue({
    _id: 'M010', name: 'Central Park', borough: 'M', acres: 0, waterfront: false,
  })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  await screen.findByRole('heading', { name: 'Central Park' })
  expect(screen.getByText('0 acres')).toBeInTheDocument()
  expect(screen.getByText('No')).toBeInTheDocument()
})

it('says when the park does not exist', async () => {
  vi.mocked(getPark).mockRejectedValue(Object.assign(new Error('missing'), { status: 404 }))
  render(<ParkDetail parkId="NOPE" onBack={() => {}} />)
  expect(await screen.findByText('Park not found.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
})

it('shows an error when the park cannot be loaded', async () => {
  vi.mocked(getPark).mockRejectedValue(new TypeError('Failed to fetch'))
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  expect(await screen.findByText('Unable to load this park. Please try again later.')).toBeInTheDocument()
})

it('retries the same park and shows loading until it recovers', async () => {
  let resolveRetry
  vi.mocked(getPark).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockReturnValueOnce(new Promise((resolve) => { resolveRetry = resolve }))
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(screen.getByText('Loading park…')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  expect(getPark).toHaveBeenNthCalledWith(2, 'M010')

  await act(async () => resolveRetry({
    _id: 'M010', name: 'Central Park', borough: 'M',
  }))
  expect(await screen.findByRole('heading', { name: 'Central Park' })).toHaveFocus()
  expect(screen.queryByText(/Unable to load this park/)).not.toBeInTheDocument()
})

it('allows another attempt after a retry also fails', async () => {
  vi.mocked(getPark).mockRejectedValue(new TypeError('Failed to fetch'))
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeEnabled()
  expect(getPark).toHaveBeenCalledTimes(2)
})

it('calls onBack from the back button', async () => {
  vi.mocked(getPark).mockReturnValue(new Promise(() => {}))
  const onBack = vi.fn()
  render(<ParkDetail parkId="M010" onBack={onBack} />)
  fireEvent.click(screen.getByRole('button', { name: '← Back to parks' }))
  expect(onBack).toHaveBeenCalled()
})

it('shows the park boundary on a map', async () => {
  const geometry = { type: 'MultiPolygon', coordinates: [] }
  vi.mocked(getPark).mockResolvedValue({
    _id: 'M010', name: 'Central Park', borough: 'M', geometry,
  })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  const map = await screen.findByTestId('park-map')
  expect(map).toHaveTextContent('Map of Central Park')
  expect(map).toHaveAttribute('data-geometry', JSON.stringify(geometry))
})

it('lists nearby parks and passes on a selection', async () => {
  vi.mocked(getPark).mockResolvedValue({ _id: 'M010', name: 'Central Park', borough: 'M' })
  const onSelect = vi.fn()
  render(<ParkDetail parkId="M010" onBack={() => {}} onSelect={onSelect} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Parks near Central Park' }))
  expect(onSelect).toHaveBeenCalledWith('M053')
})

it('moves focus to the park name once it loads', async () => {
  vi.mocked(getPark).mockResolvedValue({ _id: 'M010', name: 'Central Park', borough: 'M' })
  render(<ParkDetail parkId="M010" onBack={() => {}} onSelect={() => {}} />)
  expect(await screen.findByRole('heading', { name: 'Central Park' })).toHaveFocus()
})

it('can save the park from its details', async () => {
  vi.mocked(getPark).mockResolvedValue({ _id: 'M010', name: 'Central Park', borough: 'M' })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  const save = await screen.findByRole('button', { name: 'Save Central Park' })
  fireEvent.click(save)
  expect(save).toHaveAttribute('aria-pressed', 'true')
})

it('offers to remove a saved park that no longer exists', async () => {
  addFavorite({ _id: 'GONE', name: 'Old Park', borough: 'M' })
  vi.mocked(getPark).mockRejectedValue(Object.assign(new Error('missing'), { status: 404 }))
  render(<ParkDetail parkId="GONE" onBack={() => {}} />)
  expect(await screen.findByText(/no longer in the NYC Parks data/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Remove from saved parks' }))
  expect(getFavorites()).toEqual([])
  expect(screen.queryByText(/no longer in the NYC Parks data/)).not.toBeInTheDocument()
  expect(screen.getByText('Park not found.')).toBeInTheDocument()
})

it('only offers removal for parks that are saved', async () => {
  vi.mocked(getPark).mockRejectedValue(Object.assign(new Error('missing'), { status: 404 }))
  render(<ParkDetail parkId="GONE" onBack={() => {}} />)
  await screen.findByText('Park not found.')
  expect(screen.queryByRole('button', { name: 'Remove from saved parks' })).not.toBeInTheDocument()
})

it('updates a saved park with the details it loads', async () => {
  addFavorite({ _id: 'M010', name: 'Central Pk', borough: 'M' })
  vi.mocked(getPark).mockResolvedValue({
    _id: 'M010', name: 'Central Park', borough: 'M', type: 'Flagship Park', acres: 840.01,
  })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  await screen.findByRole('heading', { name: 'Central Park' })
  expect(getFavorites()[0]).toMatchObject({ name: 'Central Park', acres: 840.01 })
})

it('links to directions in a new tab', async () => {
  vi.mocked(getPark).mockResolvedValue({
    _id: 'M010', name: 'Central Park', borough: 'M', address: '1000 5 AVENUE',
  })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  const link = await screen.findByRole('link', {
    name: 'Get directions to Central Park in Google Maps (opens in a new tab)',
  })
  expect(link).toHaveTextContent('Get directions')
  expect(new URL(link.href).searchParams.get('destination')).toBe('1000 5 AVENUE, Manhattan, NY')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
})

it('leaves out directions when the park has no location', async () => {
  vi.mocked(getPark).mockResolvedValue({ _id: 'M010', name: 'Central Park' })
  render(<ParkDetail parkId="M010" onBack={() => {}} />)
  await screen.findByRole('heading', { name: 'Central Park' })
  expect(screen.queryByRole('link', { name: /Get directions/ })).not.toBeInTheDocument()
})

it('names the page after the open park and restores the title when closed', async () => {
  document.title = 'NYC Parks'
  vi.mocked(getPark).mockResolvedValue({ _id: 'M010', name: 'Central Park', borough: 'M' })
  const { unmount } = render(<ParkDetail parkId="M010" onBack={() => {}} />)
  await screen.findByRole('heading', { name: 'Central Park' })
  expect(document.title).toBe('Central Park · NYC Parks')
  unmount()
  expect(document.title).toBe('NYC Parks')
})

it('keeps the page title while the park is loading or missing', async () => {
  document.title = 'NYC Parks'
  vi.mocked(getPark).mockRejectedValue(Object.assign(new Error('missing'), { status: 404 }))
  render(<ParkDetail parkId="NOPE" onBack={() => {}} />)
  await screen.findByText('Park not found.')
  expect(document.title).toBe('NYC Parks')
})
