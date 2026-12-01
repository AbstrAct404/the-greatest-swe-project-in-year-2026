import { describe, expect, it } from 'vitest'
import { directionsUrl } from './directions.js'

function destination(url) {
  return new URL(url).searchParams.get('destination')
}

describe('directionsUrl', () => {
  it('links to Google Maps directions', () => {
    const url = new URL(directionsUrl({ address: '1000 5 AVENUE', borough: 'M' }))
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/')
    expect(url.searchParams.get('api')).toBe('1')
  })

  it('uses the street address and borough name', () => {
    expect(destination(directionsUrl({ address: '1000 5 AVENUE', borough: 'M' })))
      .toBe('1000 5 AVENUE, Manhattan, NY')
  })

  it('leaves out a borough it does not recognize', () => {
    expect(destination(directionsUrl({ address: '1000 5 AVENUE', borough: 'Z' })))
      .toBe('1000 5 AVENUE, NY')
  })

  it('prefers the address over the center point', () => {
    const park = {
      address: '95 PROSPECT PARK WEST', borough: 'B',
      centroid: { type: 'Point', coordinates: [-73.969, 40.661] },
    }
    expect(destination(directionsUrl(park))).toBe('95 PROSPECT PARK WEST, Brooklyn, NY')
  })

  it.each(['', '   ', undefined, 42])('falls back to the center point as lat,lng when the address is %j', (address) => {
    const park = { address, borough: 'B', centroid: { type: 'Point', coordinates: [-73.969, 40.661] } }
    expect(destination(directionsUrl(park))).toBe('40.661,-73.969')
  })

  it.each([
    ['no location at all', {}],
    ['a center point without numbers', { centroid: { coordinates: ['x', null] } }],
    ['an empty center point', { centroid: { coordinates: [] } }],
    ['no park', undefined],
  ])('returns null for %s', (_, park) => {
    expect(directionsUrl(park)).toBeNull()
  })
})
