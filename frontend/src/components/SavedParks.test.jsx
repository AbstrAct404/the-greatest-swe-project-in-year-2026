import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { FAVORITES_KEY, addFavorite, getFavorites, removeFavorite } from '../favorites.js'
import SavedParks from './SavedParks.jsx'

const CENTRAL = { _id: 'M010', name: 'Central Park', borough: 'M', type: 'Flagship Park', acres: 840.01 }
const BRYANT = { _id: 'M008', name: 'Bryant Park', borough: 'M', type: 'Neighborhood Park', acres: 9.6 }

it('shows nothing until a park is saved', () => {
  render(<SavedParks onSelect={() => {}} />)
  expect(screen.queryByRole('heading', { name: /Saved parks/ })).not.toBeInTheDocument()
})

it('lists saved parks in the order they were saved', () => {
  addFavorite(CENTRAL)
  addFavorite(BRYANT)
  render(<SavedParks onSelect={() => {}} />)
  expect(screen.getByRole('heading', { name: 'Saved parks (2)' })).toBeInTheDocument()
  const names = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
  expect(names).toEqual(['Central Park', 'Bryant Park'])
  expect(screen.getByText('Manhattan · Flagship Park')).toBeInTheDocument()
})

it('shows the address of a saved park', () => {
  addFavorite({ ...BRYANT, address: '42 St & 6 Av' })
  render(<SavedParks onSelect={() => {}} />)
  expect(screen.getByText('42 St & 6 Av')).toBeInTheDocument()
})

it('opens a saved park', () => {
  addFavorite(CENTRAL)
  const onSelect = vi.fn()
  render(<SavedParks onSelect={onSelect} />)
  fireEvent.click(screen.getByRole('button', { name: 'View details for Central Park' }))
  expect(onSelect).toHaveBeenCalledWith('M010')
})

it('drops a park when it is unsaved, and hides once empty', () => {
  addFavorite(CENTRAL)
  addFavorite(BRYANT)
  render(<SavedParks onSelect={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Save Central Park' }))
  expect(screen.getByRole('heading', { name: 'Saved parks (1)' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Central Park' })).not.toBeInTheDocument()
  act(() => removeFavorite('M008'))
  expect(screen.queryByRole('heading', { name: /Saved parks/ })).not.toBeInTheDocument()
})

const PROSPECT = { _id: 'B073', name: 'Prospect Park', borough: 'B', address: '95 Prospect Park West' }

it('combines name or address search with borough filtering without removing saved parks', () => {
  addFavorite(CENTRAL)
  addFavorite(BRYANT)
  addFavorite(PROSPECT)
  render(<SavedParks onSelect={() => {}} />)
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search saved parks' }), {
    target: { value: '  PROSPECT PARK WEST ' },
  })
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Prospect Park'])
  fireEvent.change(screen.getByRole('combobox', { name: 'Saved park borough' }), { target: { value: 'M' } })
  expect(screen.getByText(/No saved parks match/)).toBeInTheDocument()
  expect(getFavorites()).toHaveLength(3)
  fireEvent.click(screen.getByRole('button', { name: 'Reset saved filters' }))
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(3)
})

it('sorts the displayed collection without changing saved order', () => {
  addFavorite(CENTRAL)
  addFavorite(BRYANT)
  render(<SavedParks onSelect={() => {}} />)
  fireEvent.change(screen.getByRole('combobox', { name: 'Order saved parks' }), {
    target: { value: 'name' },
  })
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Bryant Park', 'Central Park'])
  expect(getFavorites().map((park) => park._id)).toEqual(['M010', 'M008'])
  fireEvent.change(screen.getByRole('combobox', { name: 'Order saved parks' }), {
    target: { value: 'newest' },
  })
  expect(screen.getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Bryant Park')
})

it('requires confirmation before clearing and allows cancellation', () => {
  addFavorite(CENTRAL)
  render(<SavedParks onSelect={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Clear all saved parks' }))
  expect(getFavorites()).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('group', { name: 'Confirm clearing saved parks' })).not.toBeInTheDocument()
  expect(getFavorites()).toHaveLength(1)
})

it('clears storage and restores the collection without replacing newly saved parks', () => {
  addFavorite(CENTRAL)
  addFavorite(BRYANT)
  render(<SavedParks onSelect={() => {}} />)
  fireEvent.click(screen.getByRole('button', { name: 'Clear all saved parks' }))
  fireEvent.click(screen.getByRole('button', { name: 'Clear saved parks' }))
  expect(JSON.parse(localStorage.getItem(FAVORITES_KEY))).toEqual([])
  expect(screen.getByText('Cleared 2 saved parks.')).toBeInTheDocument()
  act(() => { addFavorite(PROSPECT); addFavorite({ ...CENTRAL, name: 'Updated Central Park' }) })
  fireEvent.click(screen.getByRole('button', { name: 'Undo clear' }))
  expect(getFavorites().map((park) => park._id)).toEqual(['B073', 'M010', 'M008'])
  expect(getFavorites()[1].name).toBe('Updated Central Park')
  expect(screen.queryByRole('button', { name: 'Undo clear' })).not.toBeInTheDocument()
})
