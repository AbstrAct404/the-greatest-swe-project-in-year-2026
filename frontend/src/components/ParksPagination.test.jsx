import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import ParksPagination from './ParksPagination.jsx'

it('navigates to first, previous, next and last pages', () => {
  const onChange = vi.fn()
  render(<ParksPagination page={3} totalPages={8} loading={false} onChange={onChange} />)
  for (const name of ['First', 'Previous', 'Next', 'Last']) {
    fireEvent.click(screen.getByRole('button', { name, exact: true }))
  }
  expect(onChange.mock.calls).toEqual([[1], [2], [4], [8]])
})

it('disables navigation at either boundary and while loading', () => {
  const props = { totalPages: 8, onChange: vi.fn() }
  const { rerender } = render(<ParksPagination {...props} page={1} loading={false} />)
  expect(screen.getByRole('button', { name: 'First', exact: true })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
  rerender(<ParksPagination {...props} page={8} loading={false} />)
  expect(screen.getByRole('button', { name: 'Last', exact: true })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  rerender(<ParksPagination {...props} page={3} loading />)
  screen.getAllByRole('button').forEach((button) => expect(button).toBeDisabled())
  expect(screen.getByRole('textbox', { name: 'Go to page' })).toBeDisabled()
})

it('jumps to a specified page using form submission', () => {
  const onChange = vi.fn()
  render(<ParksPagination page={1} totalPages={8} loading={false} onChange={onChange} />)
  const input = screen.getByRole('textbox', { name: 'Go to page' })
  fireEvent.change(input, { target: { value: ' 5 ' } })
  fireEvent.submit(input.closest('form'))
  expect(onChange).toHaveBeenCalledWith(5)
})

it.each(['', '0', '-1', '9', '1.5', 'hello', '1e0', '9007199254740993'])(
  'rejects invalid page %s without changing pages', (value) => {
    const onChange = vi.fn()
    render(<ParksPagination page={1} totalPages={8} loading={false} onChange={onChange} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Go to page' }), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Go', exact: true }))
    expect(screen.getByRole('alert')).toHaveTextContent('from 1 to 8')
    expect(onChange).not.toHaveBeenCalled()
  },
)

it('updates the field after page navigation and does not reload the current page', () => {
  const onChange = vi.fn()
  const { rerender } = render(<ParksPagination page={3} totalPages={8} loading={false} onChange={onChange} />)
  rerender(<ParksPagination page={1} totalPages={2} loading={false} onChange={onChange} />)
  expect(screen.getByRole('textbox', { name: 'Go to page' })).toHaveValue('1')
  fireEvent.click(screen.getByRole('button', { name: 'Go', exact: true }))
  expect(onChange).not.toHaveBeenCalled()
})

it('does not offer a jump for a single page', () => {
  render(<ParksPagination page={1} totalPages={1} loading={false} onChange={() => {}} />)
  expect(screen.getByRole('button', { name: 'Go', exact: true })).toBeDisabled()
})
