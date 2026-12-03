import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { geocode, nearParks, parksAt } from '../api.js'
import { formatDistance } from '../distance.js'
import FindNearby from './FindNearby.jsx'

vi.mock('../api.js', () => ({
  geocode: vi.fn(), nearParks: vi.fn(), parksAt: vi.fn(),
}))

const TIMES_SQUARE = {
  lat: 40.7562, lng: -73.98653, label: 'TIMES SQUARE, New York, NY, USA',
}
const DUFFY = { _id: 'M361', name: 'Father Duffy Square', distance: 0 }
const BRYANT = { _id: 'M008', name: 'Bryant Park', distance: 394.2 }

function searchFor(text) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Address or place' }), {
    target: { value: text },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Find parks' }))
}

function mockLocation(getCurrentPosition) {
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition }, configurable: true,
  })
}

beforeEach(() => {
  vi.mocked(geocode).mockReset()
  vi.mocked(nearParks).mockReset()
  vi.mocked(parksAt).mockReset()
})

afterEach(() => {
  delete navigator.geolocation
})

it('formats distances', () => {
  expect(formatDistance(0)).toBe('here')
  expect(formatDistance(394.2)).toBe('394 m')
  expect(formatDistance(1530)).toBe('1.5 km')
})

it('finds parks near an address, closest first', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValue([DUFFY, BRYANT])
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)

  searchFor('  Times Square  ')

  expect(screen.getByText('Finding parks…')).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Bryant Park' })).toBeInTheDocument()
  expect(screen.getByText('394 m')).toBeInTheDocument()
  expect(screen.getByText(/within 1 km of TIMES SQUARE/)).toBeInTheDocument()
  expect(geocode).toHaveBeenCalledWith('Times Square')
  expect(nearParks).toHaveBeenCalledWith({
    lat: 40.7562, lng: -73.98653, radius: 1000, limit: 10,
  })
  expect(parksAt).toHaveBeenCalledWith({ lat: 40.7562, lng: -73.98653 })
})

it('says which park the address is in', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValue([DUFFY])
  vi.mocked(parksAt).mockResolvedValue([DUFFY])
  render(<FindNearby onSelect={() => {}} />)

  searchFor('Times Square')

  const banner = await screen.findByText(/is in/)
  expect(banner).toHaveTextContent('TIMES SQUARE, New York, NY, USA is in Father Duffy Square.')
})

it('opens a park when it is clicked', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValue([BRYANT])
  vi.mocked(parksAt).mockResolvedValue([])
  const onSelect = vi.fn()
  render(<FindNearby onSelect={onSelect} />)

  searchFor('Times Square')
  fireEvent.click(await screen.findByRole('button', { name: 'Bryant Park' }))

  expect(onSelect).toHaveBeenCalledWith('M008')
})

it('says when there are no parks nearby', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValue([])
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)

  searchFor('Times Square')

  expect(await screen.findByText(/No parks within 1 km/)).toBeInTheDocument()
})

it('ignores a blank address', () => {
  render(<FindNearby onSelect={() => {}} />)
  searchFor('   ')
  expect(geocode).not.toHaveBeenCalled()
})

it('prevents duplicate address requests until the whole search finishes', async () => {
  let resolveAddress
  let resolveNearby
  mockLocation(vi.fn())
  vi.mocked(geocode).mockReturnValue(new Promise((resolve) => { resolveAddress = resolve }))
  vi.mocked(nearParks).mockReturnValue(new Promise((resolve) => { resolveNearby = resolve }))
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)
  searchFor('Times Square')
  const input = screen.getByRole('textbox', { name: 'Address or place' })
  expect(input).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Find parks' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeDisabled()
  fireEvent.submit(input.closest('form'))
  expect(geocode).toHaveBeenCalledTimes(1)

  await act(async () => resolveAddress(TIMES_SQUARE))
  expect(screen.getByRole('button', { name: 'Find parks' })).toBeDisabled()
  await act(async () => resolveNearby([]))
  await screen.findByText(/No parks within 1 km/)
  expect(input).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Find parks' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeEnabled()
})

it('blocks searches while locating and restores controls after location denial', async () => {
  let denyLocation
  const getCurrentPosition = vi.fn((success, failure) => { denyLocation = failure })
  mockLocation(getCurrentPosition)
  render(<FindNearby onSelect={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
  expect(screen.getByText('Getting your location…')).toBeInTheDocument()
  const locationButton = screen.getByRole('button', { name: 'Use my location' })
  expect(locationButton).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Find parks' })).toBeDisabled()
  fireEvent.click(locationButton)
  expect(getCurrentPosition).toHaveBeenCalledTimes(1)
  await act(async () => denyLocation({ code: 1 }))
  expect(locationButton).toBeEnabled()
  expect(screen.getByRole('textbox', { name: 'Address or place' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Find parks' })).toBeDisabled()
  expect(geocode).not.toHaveBeenCalled()
})

it('says when the address cannot be found', async () => {
  vi.mocked(geocode).mockRejectedValue(Object.assign(new Error('missing'), { status: 404 }))
  render(<FindNearby onSelect={() => {}} />)

  searchFor('zzzzqqq')

  expect(await screen.findByText(/Couldn't find that address/)).toBeInTheDocument()
  expect(nearParks).not.toHaveBeenCalled()
})

it('shows an error when the search fails', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockRejectedValue(new TypeError('Failed to fetch'))
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)

  searchFor('Times Square')

  expect(await screen.findByText(/Unable to find parks right now/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Find parks' })).toBeEnabled()
})

it('shows a friendly message for a generic geocoding failure', async () => {
  vi.mocked(geocode).mockRejectedValue(
    Object.assign(new Error('Address lookup is temporarily unavailable.'), {
      status: 503,
    }),
  )
  render(<FindNearby onSelect={() => {}} />)

  searchFor('Times Square')

  expect(await screen.findByText(
    'Unable to find parks right now. Please try again later.',
  )).toBeInTheDocument()
  expect(screen.queryByText(
    'Address lookup is temporarily unavailable.',
  )).not.toBeInTheDocument()
})

it('hides the location button when the browser has no location support', () => {
  render(<FindNearby onSelect={() => {}} />)
  expect(screen.queryByRole('button', { name: 'Use my location' })).not.toBeInTheDocument()
})

it('finds parks around the user and says which park they are in', async () => {
  mockLocation((success) => success({ coords: { latitude: 40.774, longitude: -73.9708 } }))
  vi.mocked(nearParks).mockResolvedValue([{ _id: 'M010', name: 'Central Park', distance: 0 }])
  vi.mocked(parksAt).mockResolvedValue([{ _id: 'M010', name: 'Central Park' }])
  render(<FindNearby onSelect={() => {}} />)

  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))

  const banner = await screen.findByText(/You're in/)
  expect(banner).toHaveTextContent("You're in Central Park.")
  expect(screen.getByText('here')).toBeInTheDocument()
  expect(nearParks).toHaveBeenCalledWith({
    lat: 40.774, lng: -73.9708, radius: 1000, limit: 10,
  })
  expect(geocode).not.toHaveBeenCalled()
})

it('explains when location access is denied', async () => {
  mockLocation((success, failure) => failure({ code: 1, message: 'denied' }))
  render(<FindNearby onSelect={() => {}} />)

  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))

  expect(await screen.findByText(/Couldn't get your location/)).toBeInTheDocument()
  expect(nearParks).not.toHaveBeenCalled()
})


function choose(name, option) {
  fireEvent.click(screen.getByRole('combobox', { name }))
  fireEvent.click(screen.getByRole('option', { name: option, exact: true }))
}

it.each([true, false])('locks the nearby filters during a request and restores them after success=%s', async (success) => {
  let finish
  let fail
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValueOnce([BRYANT])
    .mockReturnValueOnce(new Promise((resolve, reject) => { finish = resolve; fail = reject }))
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)
  searchFor('Times Square')
  expect(screen.getByRole('combobox', { name: 'Within' })).toBeDisabled()
  expect(screen.getByRole('combobox', { name: 'Nearby park type' })).toBeDisabled()
  await screen.findByRole('button', { name: 'Bryant Park' })

  choose('Within', '2 km')
  const radius = screen.getByRole('combobox', { name: 'Within' })
  const type = screen.getByRole('combobox', { name: 'Nearby park type' })
  expect(radius).toBeDisabled()
  expect(type).toBeDisabled()
  fireEvent.click(type)
  fireEvent.keyDown(radius, { key: 'ArrowDown' })
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

  await act(async () => {
    if (success) finish([BRYANT])
    else fail(new Error('Unavailable'))
  })
  expect(radius).toBeEnabled()
  expect(type).toBeEnabled()
  expect(radius).toHaveTextContent('2 km')
  expect(type).toHaveTextContent('All types')
  expect(nearParks).toHaveBeenCalledTimes(2)
})

it('searches with the chosen radius and park type', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValue([BRYANT])
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)

  choose('Within', '5 km')
  choose('Nearby park type', 'Playground')
  expect(nearParks).not.toHaveBeenCalled()
  searchFor('Times Square')

  expect(await screen.findByText(/Playground parks within 5 km of TIMES SQUARE/)).toBeInTheDocument()
  expect(nearParks).toHaveBeenCalledWith({
    lat: 40.7562, lng: -73.98653, radius: 5000, limit: 10, type: 'Playground',
  })
})

it('searches the same spot again when a filter changes', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValueOnce([BRYANT]).mockResolvedValueOnce([])
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)
  searchFor('Times Square')
  await screen.findByText(/Parks within 1 km/)

  choose('Within', '500 m')

  expect(await screen.findByText(/No parks within 500 m of TIMES SQUARE/)).toBeInTheDocument()
  expect(geocode).toHaveBeenCalledTimes(1)
  expect(nearParks).toHaveBeenLastCalledWith({
    lat: 40.7562, lng: -73.98653, radius: 500, limit: 10,
  })
})

it('names the park type when none are nearby', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValue([])
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)
  choose('Nearby park type', 'Garden')
  searchFor('Times Square')
  expect(await screen.findByText('No Garden parks within 1 km of TIMES SQUARE, New York, NY, USA.'))
    .toBeInTheDocument()
})

it('shows an error when searching again fails', async () => {
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValueOnce([BRYANT])
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={() => {}} />)
  searchFor('Times Square')
  await screen.findByRole('button', { name: 'Bryant Park' })

  choose('Within', '2 km')

  expect(await screen.findByText(/Unable to find parks right now/)).toBeInTheDocument()
})


it('limits addresses to the server maximum of 200 characters', () => {
  render(<FindNearby onSelect={vi.fn()} />)

  expect(screen.getByRole('textbox', { name: 'Address or place' }))
    .toHaveAttribute('maxLength', '200')
})

it('allows an address at the 200-character boundary', async () => {
  const address = 'x'.repeat(200)
  vi.mocked(geocode).mockResolvedValue(TIMES_SQUARE)
  vi.mocked(nearParks).mockResolvedValue([])
  vi.mocked(parksAt).mockResolvedValue([])
  render(<FindNearby onSelect={vi.fn()} />)

  searchFor(address)

  expect(await screen.findByText(/No parks within/)).toBeInTheDocument()
  expect(geocode).toHaveBeenCalledExactlyOnceWith(address)
})

it('enables address search only when the address contains text', () => {
  mockLocation(vi.fn())
  render(<FindNearby onSelect={() => {}} />)
  const input = screen.getByRole('textbox', { name: 'Address or place' })
  const search = screen.getByRole('button', { name: 'Find parks' })
  expect(search).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeEnabled()

  fireEvent.change(input, { target: { value: '   ' } })
  expect(search).toBeDisabled()
  fireEvent.change(input, { target: { value: 'Times Square' } })
  expect(search).toBeEnabled()
  fireEvent.change(input, { target: { value: '' } })
  expect(search).toBeDisabled()
  expect(geocode).not.toHaveBeenCalled()
})
