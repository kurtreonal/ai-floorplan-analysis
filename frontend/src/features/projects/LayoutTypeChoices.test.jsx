/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LayoutTypeChoices } from './LayoutTypeChoices.jsx'
import { allowedLayoutsForScopes } from './projectIntake.js'

afterEach(cleanup)

describe('layout type choices (T1.3)', () => {
  it('shows only the layouts the project scope allows', () => {
    render(<LayoutTypeChoices value={[]} onChange={() => {}} allowed={['lighting', 'power']} />)
    expect(screen.getByLabelText('Lighting layout')).toBeTruthy()
    expect(screen.getByLabelText('Power layout')).toBeTruthy()
    expect(screen.queryByLabelText('Data layout')).toBeNull()
  })

  it('drops a pre-selected layout outside the scope and keeps choices inside it', () => {
    const onChange = vi.fn()
    render(<LayoutTypeChoices value={['power', 'data']} onChange={onChange} allowed={['data']} />)
    expect(onChange).toHaveBeenCalledWith(['data'])
    fireEvent.click(screen.getByLabelText('Data layout'))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('shows all three layouts when no scope restricts them', () => {
    render(<LayoutTypeChoices value={[]} onChange={() => {}} />)
    expect(screen.getAllByRole('checkbox')).toHaveLength(3)
  })

  it('maps scopes to layouts the same way as the backend (CCTV uses data)', () => {
    expect(allowedLayoutsForScopes(['electrical'])).toEqual(['lighting', 'power'])
    expect(allowedLayoutsForScopes(['cctv'])).toEqual(['data'])
    expect(allowedLayoutsForScopes([])).toEqual(['lighting', 'power', 'data'])
  })
})
