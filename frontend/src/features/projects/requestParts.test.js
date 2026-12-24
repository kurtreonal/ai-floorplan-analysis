import { expect, it } from 'vitest'
import { intakeValues } from './projectIntake.js'
import { checkFloors, checkRequest, floorLabel, newFloor } from './requestParts.js'

const good = { ...intakeValues(), name: 'House', location: 'Pasig', contactNumber: '0917 555 0101', serviceCategory: 'renovation', serviceScopes: ['electrical'], allocatedBudget: '₱90,000', blueprintAvailability: 'later', size: '' }
const file = {}

it('names every answer that is missing, in the order of the page', () => {
  expect(Object.keys(checkRequest({ ...intakeValues(), size: '' }, { today: '2026-12-24' }))).toEqual(['name', 'location', 'contactNumber', 'serviceCategory', 'serviceScopes', 'allocatedBudget', 'blueprintAvailability'])
  expect(checkRequest(good, { today: '2026-12-24' })).toEqual({})
  expect(checkRequest({ ...good, allocatedBudget: 'forty' }, { today: '2026-12-24' })).toHaveProperty('allocatedBudget')
})

it('takes no past start date, except the one that is already saved', () => {
  const past = { ...good, preferredStartDate: '2026-12-01' }
  expect(checkRequest(past, { today: '2026-12-24' })).toEqual({ preferredStartDate: 'Choose today or a later date.' })
  expect(checkRequest(past, { today: '2026-12-24', savedDate: '2026-12-01' })).toEqual({})
})

it('asks for the size of the place when there is no plan', () => {
  const none = { ...good, blueprintAvailability: 'unavailable' }
  expect(checkRequest(none, { today: '2026-12-24', sizeNeeded: true })).toHaveProperty('size')
  expect(checkRequest({ ...none, size: '10 m by 8 m' }, { today: '2026-12-24', sizeNeeded: true })).toEqual({})
})

// T2.4 (panel item S17): three separate files only when the project allows all three layouts.
it('needs a file for each floor, and all three when they are apart', () => {
  const problem = (row, allowed) => Object.values(checkFloors([{ ...newFloor(), ...row }], allowed))
  expect(problem({}, ['power'])).toEqual(['Choose a file for this floor.'])
  expect(problem({ file }, ['power'])).toEqual([])
  expect(problem({ file }, ['lighting', 'power'])).toEqual(['Tick what this file shows.'])
  expect(problem({ apart: true, files: { lighting: file } }, ['lighting', 'power', 'data'])).toEqual(['Choose the lighting, power and data files.'])
  expect(problem({ apart: true, file, types: ['power'] }, ['lighting', 'power'])).toEqual([])
  expect(problem({ sent: true }, ['power'])).toEqual([])
})

it('calls an unnamed floor by its number', () => {
  expect(floorLabel({ name: 'Pending floor 2' })).toBe('Floor 2')
  expect(floorLabel({ name: 'Ground floor' })).toBe('Ground floor')
})
