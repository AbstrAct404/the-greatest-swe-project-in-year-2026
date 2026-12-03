import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ParkCard from './ParkCard.jsx'

it.each([null, undefined, NaN])('shows a fallback for unavailable acreage %s', (acres) => {
  render(<ParkCard park={{
    _id: 'example', name: 'Example Park', borough: 'M',
    type: 'Neighborhood Park', acres,
  }} />)
  expect(screen.getByText('Size not listed')).toBeInTheDocument()
})

it('keeps zero acreage visible', () => {
  render(<ParkCard park={{
    _id: 'example', name: 'Example Park', borough: 'M', acres: 0,
  }} />)
  expect(screen.getByText('0 acres')).toBeInTheDocument()
})

it.each([null, undefined, ''])('shows a fallback for a missing type %s', (type) => {
  render(<ParkCard park={{
    _id: 'example', name: 'Example Park', borough: 'M', type, acres: 1.5,
  }} />)
  expect(screen.getByText('Manhattan · Type not listed')).toBeInTheDocument()
})

it.each([
  ['X', 'Bronx'], ['B', 'Brooklyn'], ['M', 'Manhattan'],
  ['Q', 'Queens'], ['R', 'Staten Island'], ['Unknown', 'Unknown'],
])('displays borough %s as %s', (borough, name) => {
  render(<ParkCard park={{
    _id: 'example', name: 'Example Park', borough,
    type: 'Neighborhood Park', acres: 1.5,
  }} />)
  expect(screen.getByText(`${name} · Neighborhood Park`)).toBeInTheDocument()
})

it('shows the park name, borough, type, and acreage', () => {
  render(<ParkCard park={{
    _id: 'example',
    name: 'Example Park',
    borough: 'Manhattan',
    type: 'Neighborhood Park',
    acres: 1.5,
  }} />)

  expect(screen.getByRole('heading', { name: 'Example Park' })).toBeInTheDocument()
  expect(screen.getByText('Manhattan · Neighborhood Park')).toBeInTheDocument()
  expect(screen.getByText('1.5 acres')).toBeInTheDocument()
})

it('offers a details button only when it can be selected', () => {
  const park = { _id: 'M010', name: 'Central Park', borough: 'M', type: 'Flagship Park', acres: 840.01 }
  const onSelect = vi.fn()
  const { rerender } = render(<ParkCard park={park} />)
  expect(screen.queryByRole('button', { name: /View details/ })).not.toBeInTheDocument()

  rerender(<ParkCard park={park} onSelect={onSelect} />)
  fireEvent.click(screen.getByRole('button', { name: 'View details for Central Park' }))
  expect(onSelect).toHaveBeenCalledWith('M010')
})

it('can save the park from its card', () => {
  const park = { _id: 'M010', name: 'Central Park', borough: 'M', type: 'Flagship Park', acres: 840.01 }
  render(<ParkCard park={park} />)
  const save = screen.getByRole('button', { name: 'Save Central Park' })
  expect(save).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(save)
  expect(save).toHaveAttribute('aria-pressed', 'true')
})

it('shows the address on the card when provided', () => {
  render(<ParkCard park={{
    _id: 'example', name: 'Example Park', borough: 'M',
    address: '  1 Test Street  ',
  }} />)
  expect(screen.getByText('1 Test Street')).toBeInTheDocument()
})

it.each([undefined, null, '', '   '])('omits an unavailable address %s', (address) => {
  const { container } = render(<ParkCard park={{
    _id: 'example', name: 'Example Park', borough: 'M', address,
  }} />)
  expect([...container.querySelectorAll('p')].some((p) => !p.textContent.trim())).toBe(false)
})
