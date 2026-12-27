/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../api/symbolLabelling.js', () => ({
  PROJECT_GROUP_PATTERN: /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/,
  getLabellingCapabilities: vi.fn(), listLabellingSets: vi.fn(), getLabellingSet: vi.fn(), getLabellingPage: vi.fn(), getLabellingSuggestions: vi.fn(),
  fetchLabellingPageImage: vi.fn(), saveLabellingRevision: vi.fn(), approveLabellingRevision: vi.fn(), exportLabellingSet: vi.fn(), createLabellingSet: vi.fn(), uploadLabellingPage: vi.fn(),
}))
vi.mock('../../api/adminLegends.js', () => ({ listAdminLegends: vi.fn() }))
vi.mock('../../api/symbolLegends.js', () => ({ fetchSymbolLegends: vi.fn() }))
// The Konva canvas needs a real <canvas>; this stand-in shows what it gets and draws a box on a click.
vi.mock('./LabellingCanvas.jsx', () => ({
  LabellingCanvas: ({ mode, items, suggestions = [], selectedSuggestionId, onCreate, children }) => <div data-testid="canvas"
    data-mode={mode} data-suggestions={suggestions.length} data-suggestion={selectedSuggestionId ?? ''} data-names={items.map(item => item.catalog_legend_id ?? item.out_of_catalog_text ?? '').join()}>
    <button type="button" onClick={() => onCreate({ x: 10, y: 10, width: 8, height: 8 }, mode)}>mock draw</button><output data-testid="counts">{children}</output>
  </div>,
}))

const api = await import('../../api/symbolLabelling.js')
const { listAdminLegends } = await import('../../api/adminLegends.js')
const { fetchSymbolLegends } = await import('../../api/symbolLegends.js')
const { AdminSymbolLabelling } = await import('./AdminSymbolLabelling.jsx')
const { AddSheets } = await import('./LabellingSetPage.jsx')
const { LabellingSheet } = await import('./LabellingSheet.jsx')

const LEGENDS = [{ id: 31, class_id: 5, name: 'Duplex convenience outlet [sheet-51:L01N]', is_active: true }, { id: 32, class_id: 6, name: 'Single-pole switch [sheet-51:L02]', is_active: true }]
const SET = { id: 4, name: 'Final test', purpose: 'sealed_test', page_count: 3, layout_page_count: 2, state_counts: { unlabelled: 1, in_progress: 0, complete: 1, approved: 0 } }
const listed = (id, page_kind, state = 'unlabelled') => ({ id, page_kind, project_group: 'set-01', state, annotation_count: 0 })
const PAGE = { id: 11, set_purpose: 'sealed_test', project_group: 'set-01', width: 1833, height: 3032, state: 'unlabelled', latest_revision_number: 0, legend_page_ids: [], latest_revision: null, approval: null }
const TRAINING = { ...PAGE, id: 21, set_purpose: 'training' }
const box = (id, x, catalog_legend_id, score) => ({ id, x, y: 10, width: 20, height: 20, catalog_legend_id, score })
const SUGGESTIONS = { items: [box('s0001', 10, 32, 0.55), box('s0002', 100, 31, 0.93), box('s0003', 200, 31, 0.97)] }
const LABELLER = { can_label: true, can_approve: false }

beforeEach(() => {
  api.getLabellingCapabilities.mockResolvedValue(LABELLER)
  api.listLabellingSets.mockResolvedValue([SET])
  api.getLabellingSet.mockResolvedValue({ ...SET, pages: [listed(11, 'layout'), listed(12, 'layout', 'complete'), listed(13, 'legend')] })
  api.getLabellingPage.mockResolvedValue(PAGE)
  api.getLabellingSuggestions.mockResolvedValue(SUGGESTIONS)
  api.fetchLabellingPageImage.mockResolvedValue(new Blob(['x']))
  listAdminLegends.mockResolvedValue(LEGENDS)
  fetchSymbolLegends.mockResolvedValue(LEGENDS.map(({ id, class_id, name }) => ({ id, class_id, name })))
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:page'); globalThis.URL.revokeObjectURL = vi.fn()
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

const button = name => screen.getByRole('button', { name })
const key = init => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init })) })
const canvas = () => screen.getByTestId('canvas').dataset, counts = () => screen.getByTestId('counts').textContent
function sheet(props) {
  const on = { onChanged: vi.fn(), onDirty: vi.fn() }
  render(<LabellingSheet pageId={11} name="Floor plan 1" capabilities={LABELLER} userId={5} legends={LEGENDS} {...on} {...props}/>)
  return on
}
const names = () => screen.getByRole('combobox', { name: 'Name for new boxes' })
const choose = (words, option) => { fireEvent.change(names(), { target: { value: words } }); fireEvent.click(screen.getByRole('option', { name: option })) }

describe('the sets', () => {
  it('opens a set at the sheet that needs work, and goes back to the same line', async () => {
    const onWork = vi.fn()
    render(<AdminSymbolLabelling onWork={onWork}/>)
    const row = (await screen.findByRole('button', { name: 'Final test' })).closest('tr')
    expect([...row.querySelectorAll('td')].map(cell => cell.textContent)).toEqual(['2', '0', '1', '1'])
    fireEvent.click(button('Final test'))
    expect(await screen.findByText(/The software shows no suggestions here, so draw every box yourself/)).toBeTruthy()
    expect(onWork).toHaveBeenLastCalledWith(true)
    await waitFor(() => expect(document.activeElement).toBe(button('All sets')))
    const list = within(screen.getByRole('navigation', { name: 'Sheets' }))
    expect(list.getAllByRole('button').map(one => one.textContent)).toEqual([expect.stringMatching(/^Floor plan 1.*not started/), expect.stringMatching(/^Floor plan 2.*sent/)])
    await waitFor(() => expect(api.getLabellingPage.mock.calls[0]?.[0]).toBe(11))
    expect(button('Download approved labels').disabled).toBe(true)
    fireEvent.click(button('All sets'))
    await waitFor(() => expect(document.activeElement).toBe(button('Final test')))
    expect(onWork).toHaveBeenLastCalledWith(false)
  })

  it('says who can open the sheets, and asks the server for nothing else', async () => {
    api.getLabellingCapabilities.mockResolvedValue({ can_label: false, can_approve: false })
    render(<AdminSymbolLabelling/>)
    expect(await screen.findByText('You can’t open these sheets')).toBeTruthy()
    expect(api.listLabellingSets).not.toHaveBeenCalled()
  })

  // The Admin's list of symbols is closed to a Designer, who used to get no names at all.
  it('gives a Designer the names from the list that is open to them', async () => {
    render(<AdminSymbolLabelling page/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Final test' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Draw a box', pressed: false }))
    choose('duplex', /Duplex convenience outlet/)
    expect(names().value).toBe('Duplex convenience outlet')
    expect(listAdminLegends).not.toHaveBeenCalled()
  })

  it('asks before it leaves boxes that are not saved', async () => {
    render(<AdminSymbolLabelling/>)
    fireEvent.click(await screen.findByRole('button', { name: 'Final test' }))
    await screen.findByTestId('canvas')
    key({ key: 'b' }); fireEvent.click(button('mock draw'))
    fireEvent.click(button('All sets'))
    const question = within(await screen.findByRole('alertdialog'))
    expect(question.getByText('Your changes on Floor plan 1 will be lost.')).toBeTruthy()
    fireEvent.click(question.getByRole('button', { name: 'Keep labelling' }))
    expect(counts()).toBe('1 box, 1 without a name')
  })
})

describe('adding sheets', () => {
  const file = (name, type) => new File([name], name, { type })
  const pick = files => fireEvent.change(screen.getByLabelText('Pictures'), { target: { files } })

  it('sends each picture with its building and kind, and leaves out what is not a picture', async () => {
    api.uploadLabellingPage.mockResolvedValue({ id: 50 })
    const onAdded = vi.fn(), onClose = vi.fn()
    render(<AddSheets setId={4} groups={['set-01']} onAdded={onAdded} onClose={onClose}/>)
    pick([file('a.png', 'image/png'), file('b.jpg', 'image/jpeg'), file('c.pdf', 'application/pdf')])
    expect(screen.getByText('c.pdf: Choose a PNG or JPG picture.')).toBeTruthy()
    fireEvent.click(button('Add sheets'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(api.uploadLabellingPage.mock.calls.map(([id, sent]) => [id, sent.file.name, sent.pageKind, sent.projectGroup])).toEqual([[4, 'a.png', 'layout', 'set-01'], [4, 'b.jpg', 'layout', 'set-01']])
    expect(onAdded).toHaveBeenCalledWith('2 floor plans added.')
  })

  it('keeps the pictures that failed, so they can be sent again', async () => {
    api.uploadLabellingPage.mockResolvedValueOnce({ id: 50 }).mockRejectedValueOnce(new Error('Already in this set.'))
    const onAdded = vi.fn(), onClose = vi.fn()
    render(<AddSheets setId={4} groups={['set-01']} onAdded={onAdded} onClose={onClose}/>)
    pick([file('a.png', 'image/png'), file('b.jpg', 'image/jpeg')])
    fireEvent.click(button('Add sheets'))
    expect(await screen.findByText('b.jpg: Already in this set.')).toBeTruthy()
    expect(screen.getByText('1 picture chosen')).toBeTruthy()
    expect(onAdded).toHaveBeenCalledWith('1 floor plan added.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('needs a building name and a picture', async () => {
    render(<AddSheets setId={4} groups={[]} onAdded={vi.fn()} onClose={vi.fn()}/>)
    fireEvent.change(screen.getByLabelText('Building or project'), { target: { value: '../x' } })
    fireEvent.click(button('Add sheets'))
    expect(await screen.findByText('Choose at least one picture.')).toBeTruthy()
    expect(screen.getByText(/Start with a letter or a number/)).toBeTruthy()
    expect(api.uploadLabellingPage).not.toHaveBeenCalled()
  })
})

describe('drawing boxes', () => {
  it('keeps the name and the tool for every new box, with undo and redo', async () => {
    sheet()
    fireEvent.click(await screen.findByRole('button', { name: 'Draw a box', pressed: false }))
    choose('duplex', /Duplex convenience outlet/)
    fireEvent.click(button('mock draw')); fireEvent.click(button('mock draw'))
    expect(canvas()).toMatchObject({ mode: 'symbol', names: '31,31' })
    expect(counts()).toBe('2 boxes')
    key({ key: 'z', ctrlKey: true }); expect(counts()).toBe('1 box')
    key({ key: 'y', ctrlKey: true }); expect(counts()).toBe('2 boxes')
    fireEvent.click(button('Undo')); expect(counts()).toBe('1 box')
    expect(screen.getByRole('group', { name: 'Names you used' }).textContent).toBe('1Duplex convenience outlet')
    key({ key: 'i' }); expect(canvas().mode).toBe('ignore')
    fireEvent.click(button('mock draw')); expect(counts()).toBe('1 box, 1 skipped area')
    key({ key: '?' })
    expect(within(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).getByText(/Ctrl \+ Shift \+ Z/)).toBeTruthy()
  })

  it('goes back to Select after a box when it should not keep drawing, and asks for the name before it saves', async () => {
    sheet()
    await screen.findByTestId('canvas')
    key({ key: 'c' }); key({ key: 'b' })
    fireEvent.click(button('mock draw'))
    expect(canvas().mode).toBe('select')
    fireEvent.click(button('Save'))
    expect(await screen.findByText(/1 box has no name yet/)).toBeTruthy()
    expect(api.saveLabellingRevision).not.toHaveBeenCalled()
  })

  it('lists a symbol from several legend sheets once', async () => {
    sheet({ legends: [...LEGENDS, { id: 33, class_id: 7, name: 'Duplex convenience outlet [sheet-10:L01]', is_active: true }] })
    fireEvent.click(await screen.findByRole('button', { name: 'Draw a box', pressed: false }))
    fireEvent.change(names(), { target: { value: 'duplex' } })
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual([expect.stringMatching(/^Duplex convenience outlet.*On 2 legend sheets/)])
  })

  it('sends the sheet only after a question, with the version it started from', async () => {
    api.saveLabellingRevision.mockResolvedValue({})
    const { onChanged } = sheet()
    fireEvent.click(await screen.findByRole('button', { name: 'Draw a box', pressed: false }))
    choose('single', /Single-pole switch/); fireEvent.click(button('mock draw'))
    fireEvent.click(button('Send for approval'))
    expect(api.saveLabellingRevision).not.toHaveBeenCalled()
    api.getLabellingPage.mockResolvedValue({ ...PAGE, state: 'complete', latest_revision_number: 1, latest_revision: { id: 8, author_user_id: 5, items: [] } })
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Send for approval' }))
    expect(await screen.findByText('Floor plan 1 was sent')).toBeTruthy()
    expect(api.saveLabellingRevision.mock.calls[0]).toEqual([11, { baseRevisionNumber: 0, markComplete: true, items: [expect.objectContaining({ kind: 'symbol', catalog_legend_id: 32, x: 10, y: 10, width: 8, height: 8 })] }])
    expect(onChanged).toHaveBeenCalled()
  })

  it('keeps the boxes when someone else saved a newer version', async () => {
    api.saveLabellingRevision.mockRejectedValue(Object.assign(new Error('A newer version was saved.'), { status: 409 }))
    sheet()
    fireEvent.click(await screen.findByRole('button', { name: 'Draw a box', pressed: false }))
    choose('single', /Single-pole switch/); fireEvent.click(button('mock draw')); fireEvent.click(button('Save'))
    expect(await screen.findByText('A newer version was saved.')).toBeTruthy()
    expect(counts()).toBe('1 box')
    fireEvent.click(button('Open the newest boxes without mine'))
    await waitFor(() => expect(counts()).toBe('0 boxes'))
  })
})

describe('approving', () => {
  const sent = author => ({ ...PAGE, state: 'complete', latest_revision_number: 2, latest_revision: { id: 8, author_user_id: author, items: [] } })
  const APPROVER = { can_label: true, can_approve: true }

  it('approves the version on screen', async () => {
    api.getLabellingPage.mockResolvedValueOnce(sent(9)).mockResolvedValue({ ...sent(9), state: 'approved', approval: { approved_at: '2026-12-24T01:00:00', is_latest: true } })
    api.approveLabellingRevision.mockResolvedValue({})
    sheet({ capabilities: APPROVER })
    fireEvent.click(await screen.findByRole('button', { name: 'Approve the boxes' }))
    expect(await screen.findByText('Floor plan 1 is approved')).toBeTruthy()
    expect(api.approveLabellingRevision).toHaveBeenCalledWith(11, 8)
  })

  it('never offers it to the person who drew the boxes', async () => {
    api.getLabellingPage.mockResolvedValue(sent(5))
    sheet({ capabilities: APPROVER })
    expect(await screen.findByText(/Nobody approves the boxes they drew/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve the boxes' })).toBeNull()
  })
})

describe('suggestions of the software', () => {
  it('never asks for them on a sheet of the final test', async () => {
    sheet()
    expect(await screen.findByText('Draw a box around each symbol on Floor plan 1')).toBeTruthy()
    expect(api.getLabellingSuggestions).not.toHaveBeenCalled()
  })

  it('goes through them by key: next, accept, remove and accept the sure ones, all with undo', async () => {
    api.getLabellingPage.mockResolvedValue(TRAINING)
    sheet({ pageId: 21 })
    expect(await screen.findByText('Check 3 suggestions on Floor plan 1')).toBeTruthy()
    key({ key: 'n' })
    expect(canvas().suggestion).toBe('s0001')
    expect(screen.getByText('Suggested by the software. Score 0.55.')).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Name of this box' }).value).toBe('Single-pole switch')
    key({ key: 'a' })
    expect(counts()).toBe('1 box, 2 suggestions')
    expect(canvas().suggestion).toBe('s0002')
    key({ key: 'x' })
    expect(canvas()).toMatchObject({ suggestions: '1', suggestion: 's0003' })
    key({ key: 'A', shiftKey: true })
    expect(counts()).toBe('2 boxes')
    key({ key: 'z', ctrlKey: true })
    expect(counts()).toBe('1 box, 1 suggestion')
    key({ key: 's' })
    expect(canvas().suggestions).toBe('0')
    expect(api.saveLabellingRevision).not.toHaveBeenCalled()
  })

  it('still lets someone draw when they did not load', async () => {
    api.getLabellingPage.mockResolvedValue(TRAINING); api.getLabellingSuggestions.mockRejectedValue(new Error('down'))
    sheet({ pageId: 21 })
    expect(await screen.findByText('The suggestions did not load. You can still draw the boxes yourself.')).toBeTruthy()
    key({ key: 'b' }); fireEvent.click(button('mock draw'))
    expect(counts()).toBe('1 box, 1 without a name')
  })
})
