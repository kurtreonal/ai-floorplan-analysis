/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HistoryTab } from './HistoryTab.jsx'
import { money } from './projectSteps.js'

afterEach(cleanup)
const PROJECT = { id: 7, client_name: 'Carla' }
const BASE = { reason: null, decided_at: '2026-12-22T09:00:00', decided_by_name: 'Test Client', final_bid: false, amount: '600.00', currency: 'PHP', agreed_price: false, outdated: false }
const stage = (name, at, more) => ({ stage: name, label: name, note: null, created_at: at, actor_name: 'Ana', ...more })
const show = (history, decisions, onRetry) => render(<HistoryTab project={PROJECT} workflow={history && { history }} decisions={decisions} onRetry={onRetry}/>)
const row = title => within(screen.getByText(title).closest('li'))

// The Admin sees who decided, when and why (T4.1, S10 and S12).
it('lists each decision with what it was about, the person and the reason', () => {
  show([], [
    { ...BASE, id: 3, subject_type: 'quotation', subject_version: 2, decision: 'approved', final_bid: true, amount: '41294.40', agreed_price: true },
    { ...BASE, id: 2, subject_type: 'quotation', subject_version: 1, decision: 'rejected', reason: 'Too high.' },
    { ...BASE, id: 1, subject_type: 'publication', subject_version: 90, decision: 'approved', outdated: true },
  ])
  expect(row(`Carla approved the final bid, version 2, ${money(41294.4)}`).getByText('Test Client, this is the agreed price')).toBeTruthy()
  const rejected = row(`Carla rejected the quotation, version 1, ${money(600)}`)
  expect(rejected.getByText('Too high.')).toBeTruthy()
  expect(rejected.queryByText(/agreed price/)).toBeNull()
  expect(row(`Carla approved the plan and its materials, ${money(600)}`).getByText('Test Client, for an earlier version of the plan or its costs')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

// Staff see to which text the client agreed (T2.2).
it('keeps the exact terms the client agreed to', () => {
  show([], [{ ...BASE, id: 1, amount: null, currency: null, subject_type: 'process_terms', subject_version: 2, decision: 'approved', terms_body: 'Second text.' }])
  expect(row('Carla agreed to version 2 of the terms').getByText('Second text.').closest('details')).toBeTruthy()
})

it('puts the stages and the answers in one list, newest first, and says an answer once', () => {
  show([stage('submitted', '2026-12-20T09:00:00'), stage('returned_to_client', '2026-12-21T09:00:00', { note: 'Send the ground floor.' }), stage('client_approved', '2026-12-22T09:00:02')],
    [{ ...BASE, id: 1, subject_type: 'publication', subject_version: 90, decision: 'approved' }, { ...BASE, id: 2, amount: null, subject_type: 'process_terms', subject_version: 1, decision: 'approved', decided_at: '2026-12-20T09:00:00', terms_body: 'Text.' }])
  expect(screen.getAllByRole('listitem').map(item => item.querySelector('p').textContent)).toEqual([`Carla approved the plan and its materials, ${money(600)}`, 'Request returned to the client', 'Request sent', 'Carla agreed to version 1 of the terms'])
  expect(screen.getByText('Send the ground floor.')).toBeTruthy()
})

it('says when there is nothing yet, and when a part could not be loaded', () => {
  show([], [])
  expect(screen.getByText('Nothing has been recorded for this project yet.')).toBeTruthy()
  cleanup()
  const retry = vi.fn()
  show([stage('submitted', '2026-12-20T09:00:00')], null, retry)
  expect(screen.getByRole('alert').textContent).toBe('A part of the history could not be loaded.')
  expect(screen.getByText('Request sent')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(retry).toHaveBeenCalled()
})
