import { useEffect, useRef, useState } from 'react'
import { getPark } from '../api.js'
import { refreshFavorite, removeFavorite, useFavorites } from '../favorites.js'
import ParkMap from './ParkMap.jsx'
import NearbyParks from './NearbyParks.jsx'
import FavoriteButton from './FavoriteButton.jsx'
import { BOROUGH_NAMES } from '../boroughs.js'
import { directionsUrl } from '../directions.js'

function ParkDetail({ parkId, onBack, onSelect }) {
  const [park, setPark] = useState(null)
  const [status, setStatus] = useState('loading')
  const [retryCount, setRetryCount] = useState(0)
  const [copyMessage, setCopyMessage] = useState('')
  const headingRef = useRef(null)
  const saved = useFavorites().some((favorite) => favorite._id === parkId)
  const directions = park && directionsUrl(park)

  async function copyParkLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopyMessage('Park link copied.')
    } catch {
      setCopyMessage('Could not copy the link. Copy it from your address bar.')
    }
  }

  function retryPark() {
    setStatus('loading')
    setRetryCount((count) => count + 1)
  }

  useEffect(() => {
    let active = true

    getPark(parkId)
      .then((result) => {
        if (active) {
          setPark(result)
          setStatus('ok')
          refreshFavorite(result)
        }
      })
      .catch((error) => {
        if (active) setStatus(error.status === 404 ? 'missing' : 'error')
      })

    return () => { active = false }
  }, [parkId, retryCount])

  // Name the browser tab (and what screen readers announce for the page)
  // after the open park, and put the old title back when it closes.
  useEffect(() => {
    if (status !== 'ok') return undefined
    const previous = document.title
    document.title = `${park.name} · NYC Parks`
    return () => { document.title = previous }
  }, [status, park])

  // Brings the page back up to the park, e.g. after picking a nearby one.
  useEffect(() => {
    if (status === 'ok') headingRef.current?.focus()
  }, [status])

  return (
    <section className="park-detail" aria-label="Park details">
      <button type="button" onClick={onBack}>← Back to parks</button>
      {status === 'loading' && <p>Loading park…</p>}
      {status === 'missing' && <p>Park not found.</p>}
      {/* A saved park can disappear from the city's data after a refresh. */}
      {status === 'missing' && saved && (
        <div>
          <p>This park is in your saved parks, but it's no longer in the NYC Parks data.</p>
          <button type="button" onClick={() => removeFavorite(parkId)}>Remove from saved parks</button>
        </div>
      )}
      {status === 'error' && (
        <div>
          <p>Unable to load this park. Please try again later.</p>
          <button type="button" onClick={retryPark}>Try again</button>
        </div>
      )}
      {status === 'ok' && (
        <>
          <h2 ref={headingRef} tabIndex={-1}>{park.name}</h2>
          <FavoriteButton park={park} />
          {directions && (
            <a
              className="directions-link"
              href={directions}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Get directions to ${park.name} in Google Maps (opens in a new tab)`}
            >Get directions</a>
          )}
          <button type="button" onClick={copyParkLink}>Copy park link</button>
          <span role="status">{copyMessage}</span>
          <ParkMap geometry={park.geometry} name={park.name} />
          <dl>
            <dt>Type</dt>
            <dd>{park.type || 'Not listed'}</dd>
            <dt>Borough</dt>
            <dd>{BOROUGH_NAMES[park.borough] ?? park.borough}</dd>
            <dt>Size</dt>
            <dd>{Number.isFinite(park.acres) ? `${park.acres} acres` : 'Not listed'}</dd>
            <dt>Address</dt>
            <dd>{park.address || 'Not listed'}</dd>
            <dt>ZIP code</dt>
            <dd>{park.zipcode || 'Not listed'}</dd>
            <dt>Waterfront</dt>
            <dd>{park.waterfront === true ? 'Yes' : park.waterfront === false ? 'No' : 'Not listed'}</dd>
          </dl>
          <NearbyParks park={park} onSelect={onSelect} />
        </>
      )}
    </section>
  )
}

export default ParkDetail
