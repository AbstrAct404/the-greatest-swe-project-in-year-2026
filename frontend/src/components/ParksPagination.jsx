import { useState } from 'react'
import './ParksPagination.css'

function PageJump({ page, totalPages, loading, onChange }) {
  const [draft, setDraft] = useState(String(page))
  const [error, setError] = useState('')

  function jump(event) {
    event.preventDefault()
    if (loading) return
    const text = draft.trim()
    const target = Number(text)
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(target) || target < 1 || target > totalPages) {
      setError(`Enter a whole page number from 1 to ${totalPages}.`)
      return
    }
    setError('')
    if (target !== page) onChange(target)
  }

  return (
      <form className="page-jump" onSubmit={jump} noValidate>
        <label htmlFor="parks-page-number">Go to page</label>
        <input id="parks-page-number" type="text" inputMode="numeric"
          value={draft} disabled={loading || totalPages <= 1}
          aria-invalid={Boolean(error)} aria-describedby={error ? 'parks-page-error' : undefined}
          onChange={(event) => { setDraft(event.target.value); setError('') }} />
        <button type="submit" disabled={loading || totalPages <= 1}>Go</button>
        {error && <p id="parks-page-error" role="alert">{error}</p>}
      </form>
  )
}

export default function ParksPagination({ page, totalPages, loading, onChange }) {
  return (
    <nav className="pagination" aria-label="Parks pagination">
      <button type="button" disabled={loading || page <= 1}
        onClick={() => onChange(1)}>First</button>
      <button type="button" disabled={loading || page <= 1}
        onClick={() => onChange(page - 1)}>Previous</button>
      <span role="status">{loading ? `Page ${page}` : `Page ${page} of ${totalPages}`}</span>
      <button type="button" disabled={loading || page >= totalPages}
        onClick={() => onChange(page + 1)}>Next</button>
      <button type="button" disabled={loading || page >= totalPages}
        onClick={() => onChange(totalPages)}>Last</button>
      <PageJump key={page} page={page} totalPages={totalPages} loading={loading} onChange={onChange} />

    </nav>
  )
}
