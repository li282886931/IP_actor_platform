import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
const loaded = await import('./QuestionRenderer').catch(() => ({}))
afterEach(cleanup)
it('renders six types with stable answer values, labels and inline validation', () => {
  expect(loaded.default).toBeTypeOf('function')
  const change = vi.fn()
  const questions = [
    { id: 's', type: 'single', title: 'Single', options: [{ id: 'a', label: 'Alpha' }] },
    { id: 'm', type: 'multiple', title: 'Multiple', options: [{ id: 'b', label: 'Beta' }] },
    { id: 't', type: 'short_text', title: 'Short', max_length: 20 },
    { id: 'l', type: 'long_text', title: 'Long', max_length: 200 },
    { id: 'n', type: 'number', title: 'Number', min_value: 0, max_value: 10, unit: '元' },
    { id: 'r', type: 'rating', title: 'Rating', min_value: 1, max_value: 5 },
  ]
  render(<loaded.default questions={questions} answers={{}} onChange={change} errors={{ t: 'Required' }} />)
  fireEvent.click(screen.getByLabelText('Alpha'))
  expect(change).toHaveBeenLastCalledWith('s', 'a')
  fireEvent.click(screen.getByLabelText('Beta'))
  expect(change).toHaveBeenLastCalledWith('m', ['b'])
  fireEvent.change(screen.getByLabelText('Short'), { target: { value: 'Text' } })
  expect(change).toHaveBeenLastCalledWith('t', 'Text')
  expect(screen.getByLabelText('Long').tagName).toBe('TEXTAREA')
  fireEvent.change(screen.getByLabelText('Number'), { target: { value: '0' } })
  expect(change).toHaveBeenLastCalledWith('n', 0)
  fireEvent.click(screen.getByLabelText('5 分'))
  expect(change).toHaveBeenLastCalledWith('r', 5)
  expect(screen.getByText('Required')).toHaveAttribute('role', 'alert')
})
