import { BOROUGH_NAMES } from './boroughs.js'

// A Google Maps directions link to a park, from wherever the viewer is.
// The street address is preferred, since it routes to the park's edge
// rather than its middle; without one, the park's center point is used.
// Returns null when the park has neither.
export function directionsUrl(park) {
  const destination = destinationFor(park)
  if (!destination) return null
  const params = new URLSearchParams({ api: '1', destination })
  return `https://www.google.com/maps/dir/?${params}`
}

function destinationFor(park) {
  const address = typeof park?.address === 'string' ? park.address.trim() : ''
  if (address) {
    const borough = BOROUGH_NAMES[park.borough]
    return [address, borough, 'NY'].filter(Boolean).join(', ')
  }
  const [lng, lat] = park?.centroid?.coordinates ?? []
  if (Number.isFinite(lat) && Number.isFinite(lng)) return `${lat},${lng}`
  return null
}
