import { useState } from 'react'
import { addFavorite, clearFavorites, useFavorites } from '../favorites.js'
import { BOROUGH_NAMES } from '../boroughs.js'
import ParkCard from './ParkCard.jsx'
import './SavedParks.css'

// Manage parks saved in this browser; preserve an undo after clearing them.
function SavedParks({ onSelect, hidden = false }) {
  const favorites = useFavorites()
  const [query, setQuery] = useState('')
  const [borough, setBorough] = useState('')
  const [sort, setSort] = useState('saved')
  const [confirmClear, setConfirmClear] = useState(false)
  const [removed, setRemoved] = useState([])
  const [message, setMessage] = useState('')
  if (favorites.length === 0 && removed.length === 0) return null

  const text = query.trim().toLowerCase()
  const visible = favorites.filter((park) => (
    (!borough || park.borough === borough) &&
    (!text || `${park.name ?? ''} ${park.address ?? ''}`.toLowerCase().includes(text))
  ))
  if (sort === 'name') visible.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
  if (sort === 'newest') visible.reverse()

  function resetFilters() {
    setQuery('')
    setBorough('')
    setSort('saved')
  }

  function clearAll() {
    setRemoved([...favorites])
    clearFavorites()
    resetFilters()
    setConfirmClear(false)
    setMessage(`Cleared ${favorites.length} saved ${favorites.length === 1 ? 'park' : 'parks'}.`)
  }

  function undoClear() {
    // Preserve any parks saved in another tab since the clear.
    removed.forEach(addFavorite)
    setRemoved([])
    setMessage('Saved parks restored.')
  }

  return (
    <section className="saved-parks" aria-labelledby="saved-parks-heading" hidden={hidden}>
      <h2 id="saved-parks-heading">Saved parks ({favorites.length})</h2>
      {favorites.length > 0 && (
        <>
          <div className="saved-parks-tools">
            <label>
              Search saved parks
              <input type="search" value={query} maxLength={200}
                placeholder="Park name or address"
                onChange={(event) => setQuery(event.target.value)} />
            </label>
            <label>
              Saved park borough
              <select value={borough} onChange={(event) => setBorough(event.target.value)}>
                <option value="">All boroughs</option>
                {Object.entries(BOROUGH_NAMES).map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </label>
            <label>
              Order saved parks
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                <option value="saved">Oldest saved first</option>
                <option value="newest">Newest saved first</option>
                <option value="name">Name A–Z</option>
              </select>
            </label>
            <button type="button" onClick={resetFilters}
              disabled={!query && !borough && sort === 'saved'}>Reset saved filters</button>
            <button type="button" onClick={() => setConfirmClear(true)}>Clear all saved parks</button>
          </div>
          {confirmClear && (
            <div className="saved-clear-confirm" role="group" aria-label="Confirm clearing saved parks">
              <p>Remove all {favorites.length} saved parks from this browser? You can undo this here.</p>
              <button type="button" onClick={clearAll}>Clear saved parks</button>
              <button type="button" onClick={() => setConfirmClear(false)}>Cancel</button>
            </div>
          )}
          <p role="status">Showing {visible.length} of {favorites.length} saved parks</p>
          {visible.length === 0 ? (
            <p>No saved parks match. Try another name, address or borough.</p>
          ) : (
            <ul className="park-list">
              {visible.map((park) => (
                <li key={park._id}><ParkCard park={park} onSelect={onSelect} /></li>
              ))}
            </ul>
          )}
        </>
      )}
      <p role="status">{message}</p>
      {removed.length > 0 && <button type="button" onClick={undoClear}>Undo clear</button>}
    </section>
  )
}

export default SavedParks
