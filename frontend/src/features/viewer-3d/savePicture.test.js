import { expect, it } from 'vitest'
import { forShow, noteLines } from './savePicture.js'

it('writes the whole note under a picture, on more lines when the picture is small', () => {
  const note = `Lakeside cottage. Planning picture. ${forShow(true)} Not an approved electrical plan.`, measure = text => text.length
  expect(noteLines(note, 200, measure)).toEqual([note])
  const lines = noteLines(note, 40, measure)
  expect(lines.length).toBeGreaterThan(1)
  expect(lines.every(line => line.length <= 40)).toBe(true)
  expect(lines.join(' ')).toBe(note)
})
it('says what in the picture is only for show', () => {
  expect(forShow(false)).toBe('The floors are only for show.')
  expect(forShow(true)).toBe('The floors are only for show. The furniture is a sample and is not part of the plan.')
  expect(forShow(false, true)).toBe('The floors and the furniture are only for show.')
  expect(forShow(true, true)).toBe('The floors and the furniture are only for show. Some of the furniture is a sample and is not part of the plan.')
})
