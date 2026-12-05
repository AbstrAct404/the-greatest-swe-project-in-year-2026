// A small stand-in for the Flask API, answering the same paths with a few
// real parks. Every request the page makes outside the app is either
// answered here or blocked, so the tests never touch the network.
import { FAKE_API_URL } from '../playwright.config.js'

export const PARKS = [
  {
    _id: 'M010', name: 'Central Park', borough: 'M', type: 'Flagship Park', acres: 840.01,
    address: '1000 5 AVENUE', zipcode: '10028', waterfront: false,
    centroid: { type: 'Point', coordinates: [-73.9654, 40.7829] },
    geometry: {
      type: 'Polygon',
      coordinates: [[[-73.9819, 40.7681], [-73.9580, 40.8005], [-73.9493, 40.7968],
        [-73.9732, 40.7644], [-73.9819, 40.7681]]],
    },
  },
  {
    _id: 'M008', name: 'Bryant Park', borough: 'M', type: 'Neighborhood Park', acres: 9.603,
    address: '42 ST. & 6 AV.', zipcode: '10018', waterfront: false,
    centroid: { type: 'Point', coordinates: [-73.9837, 40.7536] },
    geometry: {
      type: 'Polygon',
      coordinates: [[[-73.9851, 40.7540], [-73.9830, 40.7551], [-73.9819, 40.7536],
        [-73.9841, 40.7525], [-73.9851, 40.7540]]],
    },
  },
  {
    _id: 'B073', name: 'Prospect Park', borough: 'B', type: 'Flagship Park', acres: 526.25,
    address: 'PROSPECT PARK WEST', zipcode: '11215', waterfront: false,
    centroid: { type: 'Point', coordinates: [-73.9690, 40.6602] },
    geometry: {
      type: 'Polygon',
      coordinates: [[[-73.9772, 40.6721], [-73.9620, 40.6683], [-73.9620, 40.6517],
        [-73.9772, 40.6555], [-73.9772, 40.6721]]],
    },
  },
]

const TIMES_SQUARE = { lat: 40.7562, lng: -73.98653, label: 'TIMES SQUARE, New York, NY, USA' }
const PER_PAGE = 50

// The list and search responses leave out boundaries, like the real API.
function summary(park) {
  const { geometry: _geometry, ...rest } = park
  return rest
}

function filtered(params) {
  const borough = params.get('borough')
  const type = params.get('park_type')
  const minAcres = Number(params.get('min_acres') ?? 0)
  return PARKS.filter((park) => (!borough || park.borough === borough)
    && (!type || park.type === type) && park.acres >= minAcres)
}

function page(parks, params) {
  const pageNumber = Number(params.get('page') ?? 1)
  return {
    parks: parks.slice((pageNumber - 1) * PER_PAGE, pageNumber * PER_PAGE).map(summary),
    total: parks.length,
    page: pageNumber,
    per_page: PER_PAGE,
  }
}

function answer(url) {
  const { pathname, searchParams: params } = new URL(url)
  if (pathname === '/health') return [200, { status: 'ok', database: 'up' }]
  if (pathname === '/geocode') return [200, TIMES_SQUARE]
  if (pathname === '/parks/at') return [200, []]
  if (pathname === '/parks/near') {
    return [200, filtered(params).filter((park) => park._id === 'M008')
      .map((park) => ({ ...summary(park), distance: 394.2 }))]
  }
  if (pathname === '/parks/search') {
    const words = (params.get('text') ?? '').toLowerCase().split(/\s+/).filter(Boolean)
    const matches = filtered(params)
      .filter((park) => words.some((word) => park.name.toLowerCase().includes(word)))
    return [200, page(matches, params)]
  }
  if (pathname === '/parks') {
    const parks = [...filtered(params)].sort((a, b) => (params.get('sort') === 'largest'
      ? b.acres - a.acres : a.name.localeCompare(b.name)))
    return [200, page(parks, params)]
  }
  const park = PARKS.find((p) => pathname === `/parks/${p._id}`)
  if (park) return [200, park]
  return [404, { message: 'Not found.' }]
}

// Install the fake API on a page, and keep a log of the API calls it makes.
export async function useFakeApi(page) {
  const calls = []
  await page.route(`${FAKE_API_URL}/**`, async (route) => {
    calls.push(route.request().url().slice(FAKE_API_URL.length))
    const [status, body] = answer(route.request().url())
    await route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(body),
    })
  })
  // Map tiles and anything else off-site: no network in tests.
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|api\.test)/, (route) => route.abort())
  return calls
}
