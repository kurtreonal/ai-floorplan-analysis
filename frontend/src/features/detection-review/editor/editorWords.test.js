import { describe, expect, it } from 'vitest'
import { scaleTask, sentText, whatNow } from './editorWords.js'

const say = more => whatNow({ canEdit: true, unsaved: false, toCheck: 0, devices: 4, ...more })
describe('the line at the top of the editor', () => {
  it('counts what waits for the designer, and is done when nothing does', () => {
    expect(say({ toCheck: 1 })).toEqual({ count: 1, text: 'device to check' })
    expect(say({ toCheck: 3, instructions: 'Use LED lights.' })).toEqual({ count: 3, text: 'devices to check', link: 'What to do', about: 'instructions' })
    expect(say()).toEqual({ text: 'Every device has an answer' })
    expect(say({ devices: 0 }).text).toBe('There are no devices on this plan yet')
  })
  it('says who a sent plan waits for, until the designer changes it', () => {
    const submission = { status: 'submitted', revision_number: 4 }
    expect(say({ submission, toCheck: 2 })).toEqual({ waiting: true, text: 'Waiting for the Admin', link: 'Version 4', about: 'sent' })
    expect(say({ submission, unsaved: true }).text).toBe('You changed the plan after you sent it')
    expect(say({ submission: { status: 'approved', revision_number: 4, decided_by_name: 'Ana Cruz' } })).toEqual({ waiting: true, text: 'Approved by Ana Cruz', link: 'Version 4', about: 'sent' })
  })
  it('leads to the note of a returned plan before the first instructions', () => {
    expect(say({ submission: { status: 'returned', message: 'Move the panel.', decided_by_name: 'Ana Cruz' }, instructions: 'Use LED lights.' })).toMatchObject({ link: 'Ana Cruz’s note', about: 'note' })
  })
  it('gives someone who only looks no task of the designer', () => {
    expect(say({ canEdit: false, submission: { status: 'submitted', revision_number: 4 } })).toEqual({ text: 'Every device has an answer' })
  })
  it('names the version and the day it was sent', () => expect(sentText({ revision_number: 2, decided_at: '2026-01-05T03:00:00Z' })).toMatch(/^Version 2, sent .*5/))
})
describe('the size of the plan', () => {
  it('asks one thing at a time, and nothing once it is known', () => {
    expect(scaleTask({ multiple_scale_views: true }).action).toBe('view')
    expect(scaleTask().label).toBe('Set the scale')
    expect(scaleTask({ pixels_per_meter: 90, estimated: true, height_basis: 'assumed' }).label).toBe('Check the scale')
    expect(scaleTask({ pixels_per_meter: 90, height_basis: 'assumed' })).toEqual({ label: 'Check the heights', action: 'heights' })
    expect(scaleTask({ pixels_per_meter: 90 })).toBeNull()
  })
})
