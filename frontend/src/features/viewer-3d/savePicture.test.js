import { expect, it } from 'vitest'
import { FOR_SHOW, noteLines } from './savePicture.js'

it('writes the whole note under a picture, on more lines when the picture is small', () => {
  const note = `Lakeside cottage. Planning picture. ${FOR_SHOW} Not an approved electrical plan.`, measure = text => text.length
  expect(noteLines(note, 200, measure)).toEqual([note])
  const lines = noteLines(note, 40, measure)
  expect(lines.length).toBeGreaterThan(1)
  expect(lines.every(line => line.length <= 40)).toBe(true)
  expect(lines.join(' ')).toBe(note)
})
