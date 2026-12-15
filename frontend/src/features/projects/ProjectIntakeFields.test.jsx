/* @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ProjectIntakeFields } from './ProjectIntakeFields.jsx'
import { localToday } from './projectIntake.js'

afterEach(cleanup)

const values = { name: '', clientName: '', contactNumber: '', location: '', allocatedBudget: '', serviceTypes: [], serviceTypeOther: '', preferredStartDate: '', blueprintAvailability: '' }
const dateInput = container => container.querySelector('input[name="preferredStartDate"]')

describe('preferred start date', () => {
  it('formats the local calendar date', () => {
    expect(localToday(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })

  it('blocks past days in the picker for a new project', () => {
    const { container } = render(<ProjectIntakeFields values={values} onChange={() => {}} />)
    expect(dateInput(container).min).toBe(localToday())
  })

  it('keeps an older saved date valid when editing', () => {
    const { container } = render(<ProjectIntakeFields values={{ ...values, preferredStartDate: '2020-02-03' }} onChange={() => {}} />)
    expect(dateInput(container).min).toBe('2020-02-03')
  })
})
