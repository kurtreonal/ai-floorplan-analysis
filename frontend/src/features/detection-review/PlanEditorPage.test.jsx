/* @vitest-environment jsdom */

import { useEffect } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { workflowRequest } from '../../api/clientWorkflow.js'
import { PlanInterpretationApiError, fetchPlanInterpretation, fetchWorkingCopy, savePlanLayout, savePlanReview, saveWorkingCopy, suggestPlacement, fetchHomerunRoutes, fetchPlacementHints } from '../../api/planInterpretation.js'
import { listFloorPlans } from '../../api/floorPlans.js'
import { fetchProject } from '../../api/projects.js'
import { fetchReviewImage } from '../../api/reviewImages.js'
import { fetchSymbolLegends } from '../../api/symbolLegends.js'
import { BOMPanel } from '../estimation/BOMPanel.jsx'
import { PlanEditorPage } from './PlanEditorPage.jsx'

const shown = vi.hoisted(() => ({ flat: null, solid: null }))
vi.mock('./PlanCanvas.jsx', () => ({ PlanCanvas: props => { shown.flat = props; return <div data-testid="flat-plan"/> } }))
vi.mock('./DraftRoomPreview.jsx', () => ({ DraftRoomPreview: props => { shown.solid = props; return <div data-testid="solid-plan"/> } }))
vi.mock('../estimation/BOMPanel.jsx', () => ({ BOMPanel: vi.fn(() => <div>Full price table</div>) }))
vi.mock('../../api/planInterpretation.js', async () => ({ ...(await vi.importActual('../../api/planInterpretation.js')), fetchPlanInterpretation: vi.fn(), fetchWorkingCopy: vi.fn(), saveWorkingCopy: vi.fn(), suggestPlacement: vi.fn(), fetchHomerunRoutes: vi.fn(), fetchPlacementHints: vi.fn(async () => []), discardWorkingCopy: vi.fn(async () => null), savePlanReview: vi.fn(), savePlanLayout: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', async () => ({ ...(await vi.importActual('../../api/clientWorkflow.js')), workflowRequest: vi.fn() }))
vi.mock('../../api/projects.js', async () => ({ ...(await vi.importActual('../../api/projects.js')), fetchProject: vi.fn() }))
vi.mock('../../api/floorPlans.js', async () => ({ ...(await vi.importActual('../../api/floorPlans.js')), listFloorPlans: vi.fn() }))
vi.mock('../../api/reviewImages.js', async () => ({ ...(await vi.importActual('../../api/reviewImages.js')), fetchReviewImage: vi.fn() }))
vi.mock('../../api/symbolLegends.js', async () => ({ ...(await vi.importActual('../../api/symbolLegends.js')), fetchSymbolLegends: vi.fn() }))

const record = {
  candidate_run_id: 'a'.repeat(32), processing_job_id: 4, floor_plan_id: 3, floor_plan_page_id: 8, review: null,
  candidate: { payload: {
    source_plane: { width_pixels: 400, height_pixels: 300 },
    walls: { truncated: false, items: [{ id: 'wall-0001', start: { x: 10, y: 10 }, end: { x: 100, y: 10 } }] },
    rooms: { truncated: false, items: [{ id: 'room-0001', label: null, boundary: [{ x: 10, y: 10 }, { x: 100, y: 10 }, { x: 100, y: 100 }] }] },
    symbols: { truncated: false, items: [{ id: 'symbol-0001', center: { x: 50, y: 50 } }] },
  } },
}
/** A copy of the record, changed by `edit(payload, copy)`. */
function plan(edit) { const copy = structuredClone(record); edit?.(copy.candidate.payload, copy); fetchPlanInterpretation.mockResolvedValue(copy); return copy }
const wires = (...segments) => payload => { payload.observed_routes = { state: 'partial', segments } }

class LoadedImage {
  naturalWidth = 400
  naturalHeight = 300
  set src(value) { this._src = value; queueMicrotask(() => this.onload?.()) }
}
let submission
beforeEach(() => {
  submission = { status: 'not_submitted', revision_number: null }
  workflowRequest.mockReset().mockImplementation(async (path, { method = 'GET', body } = {}) => {
    if (!path.endsWith('/submission')) throw new Error('Not in this test.')
    if (method === 'POST') submission = { status: 'submitted', revision_number: body.revision_number, note: body.note }
    return submission
  })
  plan()
  fetchProject.mockReset().mockResolvedValue({ id: 1, name: 'Test House' })
  listFloorPlans.mockReset().mockResolvedValue([{ id: 3, original_filename: 'ground.png' }])
  fetchReviewImage.mockReset().mockResolvedValue(new Blob(['png'], { type: 'image/png' }))
  fetchSymbolLegends.mockReset().mockResolvedValue([{ id: 9, class_id: 4, name: 'Approved light' }])
  savePlanReview.mockReset().mockImplementation(async (_floorPlanId, body) => ({ ...structuredClone(record), review: { id: 1, reviewed_by_user_id: 2, created_at: '2026-09-09T00:00:00Z', ...body,
    revision_number: (body.expected_revision_number || 0) + 1, symbols: body.symbols.map(symbol => ({ ...symbol, class_id: 4, class_name: 'Approved light' })) } }))
  savePlanLayout.mockReset()
  fetchWorkingCopy.mockReset().mockResolvedValue(null)
  saveWorkingCopy.mockReset().mockImplementation(async (id, body) => ({ version: body.expected_version + 1 }))
  vi.stubGlobal('Image', LoadedImage)
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('No network in tests'))))
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('CSS', { escape: text => text })
  Element.prototype.scrollIntoView ??= () => {}
  URL.createObjectURL = vi.fn(() => 'blob:demo')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  // Only an Admin's approval makes a layout. Nothing in the editor may write one.
  expect(savePlanLayout).not.toHaveBeenCalled()
  for (const [, body] of savePlanReview.mock.calls) expect(body).toMatchObject({ review_complete: false, approved_for_layout: false })
  cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals()
})

/** Gives the editor a material list, as the price table does once it is loaded. */
function withBOM(bom) {
  const usual = BOMPanel.getMockImplementation()
  BOMPanel.mockImplementation(({ onBOMChange }) => { useEffect(() => { onBOMChange?.(bom) }, [onBOMChange]); return <div>Full price table</div> })
  onTestFinished(() => BOMPanel.mockImplementation(usual))
}
async function open(props) {
  const view = render(<PlanEditorPage session={{ user: { role: 'DESIGNER' } }} projectId={1} projectFloorId={2} floorPlanId={3} processingJobId={4} {...props}/>)
  await screen.findByTestId('flat-plan')
  return view
}
const press = name => fireEvent.click(screen.getByRole('button', { name }))
/** Fills in a field and leaves it, as someone who types does. */
function type(label, value) { const field = screen.getByLabelText(label); fireEvent.change(field, { target: { value } }); fireEvent.blur(field) }
const value = label => screen.getByLabelText(label).value
/** Selects something on the drawing, as a click on it does. */
const pick = (kind, id) => act(() => shown.flat.onSelect({ kind, id }))
const draft = () => shown.flat.draft
const counts = () => ['walls', 'rooms', 'symbols'].map(list => draft()[list].length)
async function solid() { press('View 3D'); await screen.findByTestId('solid-plan') }
async function save() {
  const before = savePlanReview.mock.calls.length
  press('Save draft')
  await waitFor(() => expect(savePlanReview).toHaveBeenCalledTimes(before + 1))
  await waitFor(() => expect(shown.flat.notice?.text).toMatch(/^Saved as version/))
  return savePlanReview.mock.calls.at(-1)[1]
}
/** Opens the plan again as the server has it after the last save. */
async function reopen(view, source = {}) {
  fetchPlanInterpretation.mockResolvedValue({ ...await savePlanReview.mock.results.at(-1).value, ...source })
  view.unmount()
  return open()
}
/** The plan's menu opens on the way down, like every menu of the app. */
function choose(item) {
  fireEvent.keyDown(document.getElementById('plan-menu'), { key: 'Enter' })
  fireEvent.click(screen.getByRole('menuitem', { name: item }))
}

describe('opening a plan', () => {
  it('starts calm: the plan, its tools, and nothing opened, selected or saved', async () => {
    await open()
    expect(counts()).toEqual([1, 1, 1])
    expect(shown.flat).toMatchObject({ selected: null, tool: 'select' })
    expect(screen.getByRole('heading', { name: /^Plan editor, Test House, / })).toBeTruthy()
    expect(screen.queryByPlaceholderText('Find by name or room')).toBeNull()
    expect(screen.queryByLabelText('Type')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Send for review' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /approve|canonical|connect walls|drawing region/i })).toBeNull()
    expect(savePlanReview).not.toHaveBeenCalled()
  })
  it('says why a plan cannot be opened and leads back to the project', async () => {
    fetchPlanInterpretation.mockRejectedValue(new PlanInterpretationApiError('You may not open this plan.', 403, 'FORBIDDEN'))
    render(<PlanEditorPage session={{ user: { role: 'DESIGNER' } }} projectId={1} floorPlanId={3} processingJobId={4}/>)
    expect((await screen.findByRole('alert')).textContent).toMatch(/may not open this plan/)
    expect(screen.getByRole('link').getAttribute('href')).toBe('#/app/projects/1')
  })
  it('lets someone who is not the designer look, and change nothing', async () => {
    await open({ session: { user: { role: 'ADMIN' } } })
    for (const name of ['Save draft', 'Send for review', 'Draw a wall', 'Add a device', 'Draw a wire', 'Add furniture']) expect(screen.queryByRole('button', { name })).toBeNull()
    for (const change of ['onUpdateSymbol', 'onDeleteSymbol', 'onAddWall', 'onUpdateWall', 'onDeleteWall', 'onAddWire', 'onMoveWirePoint', 'onAddRoom', 'onAddFurniture', 'onUpdateFurniture', 'onTurnFurniture', 'onDeleteFurniture']) expect(shown.flat[change]).toBeUndefined()
    pick('symbol', 'symbol-0001')
    expect(screen.getByLabelText('Type').matches(':disabled')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  })
  it('keeps walls that were set for this drawing, without changing what the software read', async () => {
    const inherited = [{ ...record.candidate.payload.walls.items[0], disposition: 'rejected' }, { id: 'manual-wall-0001', disposition: 'added', start: { x: 20.25, y: 30.5 }, end: { x: 20.25, y: 90.5 } }]
    const source = plan((_payload, copy) => { copy.draft_walls = inherited })
    await open()
    const body = await save()
    expect(body.walls).toEqual(inherited)
    expect(body.expected_revision_number).toBeNull()
    expect(source.candidate.payload.walls.items).toHaveLength(1)
  })
  it('tells how the plan was read only when asked, in both views, and keeps open questions open', async () => {
    const before = plan(payload => {
      payload.walls.truncated = true
      payload.observed_routes = { state: 'partial', segments: [], recovery: { stop_reason: 'resource_limit', passes: [], devices: [{ symbol_id: 'symbol-0001', state: 'unresolved_observed', reason: 'partial_source_evidence' }] } }
    })
    await open()
    expect(screen.queryByText(/followed the wires/)).toBeNull()
    choose('About this plan')
    const about = screen.getByRole('dialog', { name: 'About this plan' })
    expect(about.textContent).toMatch(/keeps the original unchanged/)
    expect(about.textContent).toMatch(/too many walls to list them all/)
    expect(about.textContent).toMatch(/followed the wires of 0 of 1 devices/)
    expect(about.textContent).toMatch(/not a permit-ready drawing/)
    fireEvent.keyDown(about, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const geometry = JSON.stringify(draft())
    await solid()
    expect(JSON.stringify(shown.solid.draft)).toBe(geometry)
    expect(shown.solid.selected).toBeNull()
    const body = await save()
    expect(body.symbols[0].disposition).toBe('unresolved')
    expect(before.candidate.payload.symbols.items).toHaveLength(1)
  })
  it.each([
    ['experimental_pull_station_template', /only pull stations/],
    ['experimental_reviewed_symbol_yolo', /only lights, smoke detectors and pull stations/],
    ['experimental_linked_legend_yolo', /only five types of device/],
    ['development_multiclass56_yolo', /learned the types from VED/],
  ])('says what %s can find, and leaves its devices open until someone answers', async (model, words) => {
    plan((_payload, copy) => { copy.candidate.provenance = { model_release_id: model } })
    await open()
    choose('About this plan')
    expect(screen.getByRole('dialog').textContent).toMatch(words)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    pick('symbol', 'symbol-0001')
    const body = await save()
    expect(body.symbols[0].disposition).toBe('unresolved')
  })
})

describe('finding and showing things', () => {
  it('opens on the list that a link asks for, and keeps it closed after that', async () => {
    const view = await open({ measurementAction: 'devices' })
    expect(value('What to list')).toBe('symbol')
    expect(document.querySelector('[data-item="symbol-0001"]')).toBeTruthy()
    fireEvent.click(document.querySelector('[data-editor-card] [aria-label^="Close"]'))
    expect(screen.queryByLabelText('What to list')).toBeNull()
    view.unmount()
    await open({ measurementAction: 'wiring' })
    expect(value('What to list')).toBe('wiring')
  })

  it('lists devices, wires and walls and goes to the one that is chosen, in both views, without changing the plan', async () => {
    plan(payload => { payload.symbols.items.push({ id: 'symbol-0002', center: { x: 50, y: 50 }, observed_label: 'Duplex outlet' }); wires({ id: 'segment-0001', points: [{ x: 10, y: 200 }, { x: 100, y: 200 }] })(payload) })
    await open()
    const geometry = JSON.stringify(draft()), inputs = () => Object.fromEntries(Object.entries(BOMPanel.mock.calls.at(-1)[0]).filter(([, item]) => typeof item !== 'function')), before = inputs()
    press('Lists')
    type('Find in this list', 'duplex')
    fireEvent.click(document.querySelector('[data-item="symbol-0002"]'))
    expect(shown.flat.selected).toMatchObject({ kind: 'symbol', id: 'symbol-0002' })
    expect(document.querySelector('[data-item="symbol-0001"]')).toBeNull()
    await solid()
    press('All devices')
    type('What to list', 'wiring')
    fireEvent.click(document.querySelector('[data-item="segment-0001"]'))
    expect(shown.solid.selected).toMatchObject({ kind: 'wiring', id: 'segment-0001' })
    press('All wires')
    type('What to list', 'wall')
    fireEvent.click(document.querySelector('[data-item="wall-0001"]'))
    expect(shown.solid.selected).toMatchObject({ kind: 'wall', id: 'wall-0001' })
    expect(JSON.stringify(shown.solid.draft)).toBe(geometry)
    expect(inputs()).toEqual(before)
    expect(screen.getByRole('button', { name: 'Undo' }).disabled).toBe(true)
    expect(savePlanReview).not.toHaveBeenCalled()
  })
  it('hides and shows layers for both views at once', async () => {
    await open()
    press('Layers')
    const wiring = screen.getByRole('checkbox', { name: 'Wiring' })
    expect(wiring.checked).toBe(true)
    fireEvent.click(wiring)
    expect(shown.flat.layers.wirings).toBe(false)
    await solid()
    expect(shown.solid.layers.wirings).toBe(false)
    expect(shown.solid.layers.rooms).toBe(true)
    expect(savePlanReview).not.toHaveBeenCalled()
  })
  it('keeps the full price table in its own layer, one step away from the plan', async () => {
    withBOM({ planning: { allowed_symbol_legend_ids: [9], display_groups: [], items: [], cost_summary: { currencies: {} } } })
    await open()
    const table = document.getElementById('plan-bom')
    expect(table.hidden).toBe(true)
    press('Lists')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Material list' }), { button: 0 })
    press('Change the prices')
    expect(table.hidden).toBe(false)
    expect(within(table).getByText('Full price table')).toBeTruthy()
    press('Back to the plan')
    expect(table.hidden).toBe(true)
  })
  it('opens the product of a device or wire straight from the price table, and at the field that is missing', async () => {
    plan(wires({ id: 'segment-0001', points: [{ x: 10, y: 20 }, { x: 30, y: 20 }] }))
    const options = { wire_materials: [{ id: 1, name: 'THHN 3.5 mm²', unit: 'roll', unit_price: 5000 }], conduit_materials: [], wire_conduit_pairs: [], device_groups: [], items: [{ material_kind: 'wire', material_id: 1, path_ids: ['segment-0001'] }] }
    withBOM({ planning: { ...options, allowed_symbol_legend_ids: [9], display_groups: [] } })
    await open()
    press('Lists')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Material list' }), { button: 0 })
    press('Change the prices')
    act(() => BOMPanel.mock.calls.at(-1)[0].onEditProduct({ kind: 'wiring', id: 'segment-0001' }, 'wire-length'))
    expect(document.getElementById('plan-bom').hidden).toBe(true)
    expect(document.activeElement).toBe(screen.getByLabelText('Meters in one roll'))
    press('Cancel')
    expect(shown.flat.selected).toMatchObject({ kind: 'wiring', id: 'segment-0001' })
  })
  it.each([['product-wire-length', 'Meters in one roll'], ['wire-height', 'Height, m']])('opens at the right field from a link that asks for %s', async (measurementAction, label) => {
    plan(wires({ id: 'segment-0001', points: [{ x: 10, y: 20 }, { x: 30, y: 20 }] }))
    withBOM({ planning: { wire_materials: [{ id: 1, name: 'THHN 3.5 mm²', unit: 'roll', unit_price: 5000 }], wire_conduit_pairs: [], items: [{ material_kind: 'wire', material_id: 1, path_ids: ['segment-0001'] }], allowed_symbol_legend_ids: [], display_groups: [] } })
    await open({ measurementAction, measurementTarget: 'segment-0001' })
    await waitFor(() => expect(document.activeElement?.closest('div')?.textContent).toContain(label.split(',')[0]))
    expect(document.activeElement.tagName).toBe('INPUT')
  })
})

describe('devices', () => {
  const several = payload => {
    payload.symbols.items[0].catalog_class_id = 4
    payload.symbols.items.push({ id: 'symbol-0002', catalog_class_id: 4, center: { x: 150, y: 150 } }, { id: 'symbol-0003', center: { x: 250, y: 250 } })
  }
  const other = { id: 19, class_id: 5, name: 'Other light' }

  it('changes the type and price of all devices like it, and never their places', async () => {
    const source = plan(several)
    fetchSymbolLegends.mockResolvedValue([{ id: 9, class_id: 4, name: 'Approved light' }, other])
    await open()
    pick('symbol', 'symbol-0001')
    expect(value('Type')).toBe('9')
    expect(screen.getByLabelText('Also change the other one like it').checked).toBe(true)
    type('Your own price for one, PHP', '100')
    type('Type', '19')
    expect(value('Your own price for one, PHP')).toBe('') // A price belongs to its type.
    type('Your own price for one, PHP', '200')
    const body = await save()
    expect(body.symbols.slice(0, 2).map(item => [item.symbol_legend_id, item.custom_unit_price, item.center])).toEqual([[19, 200, { x: 50, y: 50 }], [19, 200, { x: 150, y: 150 }]])
    expect(body.symbols[2].symbol_legend_id).toBeNull()
    expect(body.symbols[2].custom_unit_price).toBeUndefined()
    expect(source.candidate.payload.symbols.items[0].catalog_class_id).toBe(4)
  })
  it('changes only the chosen device when asked to', async () => {
    plan(several)
    fetchSymbolLegends.mockResolvedValue([{ id: 9, class_id: 4, name: 'Approved light' }, other])
    await open()
    pick('symbol', 'symbol-0001')
    fireEvent.click(screen.getByLabelText('Also change the other one like it'))
    type('Type', '19')
    expect((await save()).symbols.map(item => item.symbol_legend_id)).toEqual([19, 9, null])
  })
  it('keeps the designer’s own price after saving', async () => {
    const view = await open()
    pick('symbol', 'symbol-0001')
    type('Your own price for one, PHP', '123.45')
    expect((await save()).symbols[0].custom_unit_price).toBe(123.45)
    await reopen(view)
    pick('symbol', 'symbol-0001')
    expect(value('Your own price for one, PHP')).toBe('123.45')
  })
  it('asks whether an unclear switch has one gang and remembers the answer', async () => {
    const source = plan(payload => Object.assign(payload.symbols.items[0], { observed_label: 'Gang switch', gang_count_proposal: { count: 1, basis: 'user_requested_default', provisional: true } }))
    fetchSymbolLegends.mockResolvedValue([{ id: 9, class_id: 4, name: 'One gang device switch', is_active: true }])
    const view = await open()
    pick('symbol', 'symbol-0001')
    fireEvent.click(within(screen.getByText('Is this a one-gang switch?').parentElement).getByRole('button'))
    expect(screen.queryByText('Is this a one-gang switch?')).toBeNull()
    expect((await save()).symbols[0].gang_count_confirmed).toBe(true)
    await reopen(view, { candidate: source.candidate })
    pick('symbol', 'symbol-0001')
    expect(screen.queryByText('Is this a one-gang switch?')).toBeNull()
  })
  it('places a device of a type this kind of plan may use, again and again until told to stop, and joins no wire to it', async () => {
    withBOM({ planning: { allowed_symbol_legend_ids: [9] } })
    fetchSymbolLegends.mockResolvedValue([{ id: 9, class_id: 4, name: 'Approved light' }, other])
    await open()
    press('Add a device')
    press('Find another device')
    const find = screen.getByRole('dialog', { name: 'Find a device' })
    expect(within(find).queryByRole('button', { name: /Other light/ })).toBeNull()
    fireEvent.click(within(find).getByRole('button', { name: /Approved light/ }))
    expect(shown.flat).toMatchObject({ tool: 'place-device', placementPresentation: { name: 'Approved light' } })
    act(() => shown.flat.onPlaceDevice({ x: 200, y: 150 }))
    expect(shown.flat.tool).toBe('place-device')
    act(() => shown.flat.onToolChange('select'))
    const body = await save()
    expect(body.symbols[1]).toMatchObject({ id: 'manual-symbol-0001', symbol_legend_id: 9, center: { x: 200, y: 150 }, disposition: 'added' })
    expect([body.observed_wiring, body.generated_wiring]).toEqual([[], []])
  })
  it('shows a device the plan leaves out, asks before it adds that layout type, and then places it', async () => {
    withBOM({ planning: { allowed_symbol_legend_ids: [9], other_symbol_legend_layouts: { 30: 'power', 31: 'data' } } })
    fetchSymbolLegends.mockResolvedValue([{ id: 9, class_id: 4, name: 'LED downlight' }, { id: 30, class_id: 30, name: 'Duplex convenience outlet' }, { id: 31, class_id: 31, name: 'Smoke detector' }])
    const usual = workflowRequest.getMockImplementation(), sent = []
    workflowRequest.mockImplementation(async (path, options = {}) => {
      if (!path.endsWith('/layout-type')) return usual(path, options)
      if (options.method === 'PUT') sent.push(options.body)
      return { revision: 6, layout_type: ['lighting'] }
    })
    await open()
    press('Add a device')
    expect(screen.getByRole('button', { name: /Smoke detector/ }).textContent).toContain('Needs Data')
    expect(shown.flat.placementPresentation.name).toBe('LED downlight')
    press('Find another device')
    const find = screen.getByRole('dialog', { name: 'Find a device' })
    fireEvent.change(within(find).getByLabelText('Name'), { target: { value: 'duplex' } })
    fireEvent.click(within(find).getByRole('button', { name: /Duplex convenience outlet.*Needs Power/ }))
    const ask = screen.getByRole('dialog', { name: 'Add Power to this plan?' })
    expect(await within(ask).findByText(/This plan shows Lighting only/)).toBeTruthy()
    expect(sent).toEqual([])
    fireEvent.click(within(ask).getByRole('button', { name: 'Add Power' }))
    await waitFor(() => expect(shown.flat.placementPresentation.name).toBe('Duplex convenience outlet'))
    expect(sent).toEqual([expect.objectContaining({ expected_version: 6, layout_type: ['lighting', 'power'] })])
    act(() => shown.flat.onPlaceDevice({ x: 200, y: 150 }))
    expect(draft().symbols.at(-1)).toMatchObject({ symbol_legend_id: 30, disposition: 'added' })
  })
  it('does not offer a layout type that the project does not include', async () => {
    withBOM({ planning: { allowed_symbol_legend_ids: [9], other_symbol_legend_layouts: { 31: 'data' } } })
    fetchProject.mockResolvedValue({ id: 1, name: 'Test House', allowed_layout_types: ['lighting', 'power'] })
    fetchSymbolLegends.mockResolvedValue([{ id: 9, class_id: 4, name: 'Approved light' }, { id: 31, class_id: 31, name: 'Smoke detector' }])
    await open()
    press('Add a device')
    press(/Smoke detector/)
    expect(screen.getByRole('dialog', { name: 'This project does not include Data' }).textContent).toMatch(/Ask the Admin/)
    expect(screen.queryByRole('button', { name: 'Add Data' })).toBeNull()
  })
  it('offers the names of the VED legend, and never a kind of wire as a device', async () => {
    fetchSymbolLegends.mockResolvedValue([{ id: 19, class_id: 70, name: '2 x 40 watts fluorescent lamp [pdf-76f411c60b6d:p1:L02]' }, { id: 20, class_id: 71, name: 'Raceway conduit concealed in ceiling [pdf-76f411c60b6d:p1:L10]' }])
    await open()
    pick('symbol', 'symbol-0001')
    expect(screen.getByRole('option', { name: /2 x 40 watts fluorescent lamp/ })).toBeTruthy()
    expect(screen.queryByRole('option', { name: /Raceway conduit/ })).toBeNull()
    type('Type', '19')
    expect((await save()).symbols[0].symbol_legend_id).toBe(19)
  })
  it('knows the type of a symbol from the training legend, but leaves the decision to the designer', async () => {
    const legend = { id: 19, class_id: 70, name: 'Reviewed downlight [sheet-08:L01]' }
    const source = plan((payload, copy) => {
      copy.candidate.provenance = { model_release_id: 'development_multiclass56_yolo' }
      payload.symbols.items[0].training_legend = { name: 'Reviewed downlight', legend_entry: 'sheet-08:L01', model_class_id: 0, dataset_sha256: 'a'.repeat(64) }
    })
    fetchSymbolLegends.mockResolvedValue([legend])
    const view = await open()
    const check = () => {
      pick('symbol', 'symbol-0001')
      expect(screen.getByRole('heading', { name: 'Reviewed downlight' })).toBeTruthy()
      expect(value('Type')).toBe('19')
      expect(screen.getByText(/sheet-08:L01/, { selector: 'dd, p, span, div' })).toBeTruthy()
    }
    check()
    const body = await save()
    expect(body.symbols[0]).toMatchObject({ symbol_legend_id: 19, disposition: 'unresolved' })
    expect(body.symbols[0].training_legend).toBeUndefined()
    await reopen(view, { candidate: source.candidate })
    check()
  })
  it('keeps a new type, a move in 3D and a removal in one version, with undo and redo', async () => {
    const source = plan((payload, copy) => { copy.candidate.provenance = { model_release_id: 'development_multiclass56_yolo' }; payload.symbols.items[0].observed_label = 'Troffer light' })
    const view = await open()
    await solid()
    act(() => shown.solid.onSelect({ kind: 'symbol', id: 'symbol-0001' }))
    expect(screen.getByRole('heading', { name: 'Troffer light' })).toBeTruthy()
    type('Type', '9')
    expect(screen.getByRole('heading', { name: 'Approved light' })).toBeTruthy()
    act(() => shown.solid.onUpdateSymbol({ ...shown.solid.draft.symbols[0], center: { x: 85, y: 65 } }))
    expect([value('Place on the drawing, X'), value('Place on the drawing, Y')]).toEqual(['85', '65'])
    press('Remove')
    expect(screen.queryByLabelText('Type')).toBeNull()
    press('Undo')
    expect(draft().symbols[0].disposition).toBe('corrected')
    press('Redo')
    const body = await save()
    expect(body.symbols[0]).toEqual({ id: 'symbol-0001', disposition: 'rejected', center: { x: 85, y: 65 }, symbol_legend_id: 9 })
    expect(body.walls[0].estimated_thickness_pixels).toBe(12) // The width of the line, not a measured thickness.
    expect(source.candidate.payload.symbols.items[0].center).toEqual({ x: 50, y: 50 })
    await reopen(view, { candidate: source.candidate })
    press('Lists')
    expect(document.querySelector('[data-item="symbol-0001"]')).toBeNull()
  })
  it('opens a corrected device as it was saved, not as the software read it', async () => {
    const source = plan((_payload, copy) => { copy.candidate.provenance = { model_release_id: 'development_multiclass56_yolo' } })
    const view = await open()
    pick('symbol', 'symbol-0001')
    type('Type', '9')
    type('Place on the drawing, X', '75')
    expect((await save()).symbols[0]).toMatchObject({ disposition: 'corrected', symbol_legend_id: 9, center: { x: 75, y: 50 } })
    await reopen(view, { candidate: source.candidate })
    pick('symbol', 'symbol-0001')
    expect([value('Type'), value('Place on the drawing, X')]).toEqual(['9', '75'])
    expect(source.candidate.payload.symbols.items[0].center).toEqual({ x: 50, y: 50 })
  })

  const keys = (key, more) => fireEvent.keyDown(window, { key, ctrlKey: true, ...more })
  it('copies a device with its settings but not its wall or wires, with undo and redo', async () => {
    const source = plan((_payload, copy) => {
      copy.draft_review = { symbols: [{ id: 'symbol-0001', disposition: 'corrected', center: { x: 50, y: 50 }, symbol_legend_id: 9, mounting_height_meters: 1.2, mounting_wall_id: 'wall-0001' }] }
      copy.observed_wiring = [{ id: 'segment-0001', disposition: 'accepted', completeness: 'partial', elevation_meters: null, points: [{ x: 10, y: 50 }, { x: 50, y: 50 }], device_attachments: [{ symbol_id: 'symbol-0001', point_index: 1 }] }]
    })
    const view = await open()
    pick('symbol', 'symbol-0001')
    fireEvent.copy(window)
    expect(screen.getByRole('button', { name: 'Undo' }).disabled).toBe(true)
    fireEvent.paste(window)
    expect(counts()).toEqual([1, 1, 2])
    fireEvent.keyDown(window, { key: 'v', metaKey: true })
    expect(counts()).toEqual([1, 1, 3])
    keys('z')
    expect(counts()).toEqual([1, 1, 2])
    keys('z', { shiftKey: true })
    expect(counts()).toEqual([1, 1, 3])
    const body = await save()
    expect(body.symbols.slice(1)).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'manual-symbol-0001', disposition: 'added', symbol_legend_id: 9, mounting_height_meters: 1.2 }), expect.objectContaining({ id: 'manual-symbol-0002', disposition: 'added' })]))
    expect(body.symbols[1].center).not.toEqual(body.symbols[2].center)
    expect(body.symbols[1]).not.toHaveProperty('mounting_wall_id')
    expect(body.observed_wiring).toEqual(source.observed_wiring)
    await reopen(view)
    expect(counts()).toEqual([1, 1, 3])
    keys('v') // Nothing was copied since the plan was opened.
    expect(counts()).toEqual([1, 1, 3])
  })
  it('leaves copy and paste in text fields alone, and ignores a held key or an empty selection', async () => {
    await open()
    keys('c'); keys('v')
    expect(counts()).toEqual([1, 1, 1])
    pick('symbol', 'symbol-0001')
    keys('c')
    for (const target of [screen.getByLabelText('Type'), screen.getByLabelText('Place on the drawing, X')]) expect(fireEvent.keyDown(target, { key: 'v', ctrlKey: true })).toBe(true)
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true'); document.body.append(editable)
    expect(fireEvent.keyDown(editable, { key: 'v', ctrlKey: true })).toBe(true)
    editable.remove()
    keys('v', { repeat: true })
    expect(counts()).toEqual([1, 1, 1])
  })
  it('pastes at the pointer under a new number, and never into a flat plan that is hidden', async () => {
    await open()
    pick('symbol', 'symbol-0001')
    keys('c')
    act(() => shown.flat.onPointerChange({ x: 230, y: 160 }))
    keys('v')
    expect(draft().symbols.at(-1)).toMatchObject({ id: 'manual-symbol-0001', center: { x: 230, y: 160 }, disposition: 'added' })
    keys('z'); keys('v')
    expect(draft().symbols.at(-1).id).toBe('manual-symbol-0002')
    await solid()
    keys('v')
    expect(draft().symbols).toHaveLength(2)
  })
})

describe('furniture', () => {
  const sized = more => plan((_payload, copy) => { copy.routing_context = { pixels_per_meter: 50, ...more } })
  const furniture = () => draft().furniture, sizes = () => ['Width, m', 'Depth, m', 'Height, m'].map(value)
  /** A click on the plan with a piece in the hand. */
  const put = (kind = 'bed_single', center = { x: 200, y: 200 }, turn_degrees = 0) => act(() => shown.flat.onAddFurniture({ kind, center, turn_degrees }))
  const bed = { id: 'furniture-0001', kind: 'bed_single', center: { x: 200, y: 200 }, turn_degrees: 0, source: 'manual' }

  it('is chosen from a list, placed until told to stop, and saved with the plan, and the material list is not asked for again', async () => {
    sized()
    const view = await open(), materials = () => BOMPanel.mock.calls.at(-1)[0].draftPreview, before = materials()
    press('Add furniture')
    expect(shown.flat).toMatchObject({ tool: 'furniture', newFurniture: null, furnitureScale: 50, furnitureTask: null })
    fireEvent.change(screen.getByLabelText('Find a piece'), { target: { value: 'bunk' } })
    press('Double deck bed')
    expect(shown.flat).toMatchObject({ tool: 'furniture', newFurniture: { kind: 'bed_double_deck' } })
    put('bed_double_deck'); put('bed_double_deck', { x: 300, y: 200 }, 90)
    expect(shown.flat).toMatchObject({ tool: 'furniture', selected: { kind: 'furniture', id: 'furniture-0002' } })
    const body = await save()
    expect(body.furniture).toEqual([{ ...bed, kind: 'bed_double_deck' }, { ...bed, id: 'furniture-0002', kind: 'bed_double_deck', center: { x: 300, y: 200 }, turn_degrees: 90 }])
    expect(before.walls).toHaveLength(1)
    expect(BOMPanel.mock.calls.map(([props]) => props.draftPreview).filter(Boolean).every(preview => preview === before || !('furniture' in preview))).toBe(true)
    await reopen(view)
    expect(furniture()).toEqual(body.furniture)
  })
  it('changes its type, size and turn in its card, and can be copied and removed, with undo and redo', async () => {
    sized()
    await open()
    put()
    expect(screen.getByRole('heading', { name: 'Single bed' })).toBeTruthy()
    type('Type', 'bed_double_deck')
    expect(screen.getByRole('heading', { name: 'Double deck bed' })).toBeTruthy()
    expect(sizes()).toEqual(['1.02', '2.28', '1.7'])
    type('Width, m', '1.2')
    expect(furniture()).toEqual([{ ...bed, kind: 'bed_double_deck', size_meters: [1.2, 2.28, 1.7] }])
    fireEvent.change(screen.getByLabelText('Depth, m'), { target: { value: '40' } })
    expect(screen.getByText('Enter a number from 0.1 to 10.')).toBeTruthy()
    fireEvent.blur(screen.getByLabelText('Depth, m')); expect(sizes()).toEqual(['1.2', '2.28', '1.7'])
    press('Use the usual size')
    expect(furniture()).toEqual([{ ...bed, kind: 'bed_double_deck' }])
    press('Turn to the right'); press('Turn to the right'); press('Turn to the left')
    expect(furniture()[0].turn_degrees).toBe(90)
    type('Turned, degrees', '30')
    act(() => shown.flat.onTurnFurniture(-90))
    expect(value('Turned, degrees')).toBe('300')
    press('Copy')
    expect(shown.flat.selected).toEqual({ kind: 'furniture', id: 'furniture-0002' })
    expect(furniture()[1]).toMatchObject({ kind: 'bed_double_deck', turn_degrees: 300 })
    expect(furniture()[1].center).not.toEqual(furniture()[0].center)
    press('Remove')
    expect(furniture()).toHaveLength(1)
    press('Undo'); expect(furniture()).toHaveLength(2)
    press('Undo'); press('Undo'); expect(furniture()[0].turn_degrees).toBe(30)
    press('Redo'); press('Redo'); press('Redo'); expect(furniture()).toEqual([{ ...bed, kind: 'bed_double_deck', turn_degrees: 300 }])
    put(); expect(furniture().at(-1).id).toBe('furniture-0003') // The number of a removed piece is not used again.
  })
  it('is moved with the tool for it or by hand, and removed from the plan', async () => {
    sized()
    await open()
    put()
    press('Move')
    expect(shown.flat.tool).toBe('move')
    act(() => shown.flat.onUpdateFurniture({ ...bed, center: { x: 120, y: 90 } }))
    expect(furniture()).toEqual([{ ...bed, center: { x: 120, y: 90 } }])
    const undo = () => screen.getByRole('button', { name: 'Undo' })
    fireEvent.click(undo())
    act(() => shown.flat.onUpdateFurniture({ ...bed })) // Put back where it was: no step.
    fireEvent.click(undo())
    expect([furniture(), undo().disabled]).toEqual([[], true])
    press('Redo')
    act(() => shown.flat.onDeleteFurniture('furniture-0001'))
    expect(furniture()).toEqual([])
  })
  it('is copied with the keys: at the pointer on the plan, and beside it in 3D', async () => {
    sized()
    await open()
    put('plant')
    const keys = key => fireEvent.keyDown(window, { key, ctrlKey: true })
    keys('c')
    act(() => shown.flat.onPointerChange({ x: 330, y: 120 }))
    keys('v')
    expect(furniture()[1]).toEqual({ ...bed, id: 'furniture-0002', kind: 'plant', center: { x: 330, y: 120 } })
    await solid()
    keys('v')
    expect(furniture()[2]).toEqual({ ...bed, id: 'furniture-0003', kind: 'plant', center: { x: 237.5, y: 200 } })
    expect(shown.solid.selected).toEqual({ kind: 'furniture', id: 'furniture-0003' })
  })
  it.each([[{ pixels_per_meter: null }, 'Set the scale'], [{ estimated: true }, 'Check the scale']])('asks for a sure scale first, and leads there: %o', async (context, label) => {
    sized(context)
    await open()
    press('Add furniture')
    expect(screen.getByText('The plan needs its scale first')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Double bed' }).disabled).toBe(true)
    press(label)
    expect(shown.flat).toMatchObject({ scalePanelOpen: true, tool: 'select', furnitureTask: { label } })
  })
  it('hides in both views at once, and shows again when a piece is added', async () => {
    sized()
    await open()
    put()
    press('Layers')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Furniture' }))
    await solid()
    expect([shown.flat.layers.furniture, shown.solid.layers.furniture]).toEqual([false, false])
    press('Copy')
    expect(shown.solid.layers.furniture).toBe(true)
  })
  it('comes back after a reload without a save, and a copy from before there was furniture still opens', async () => {
    sized()
    await open()
    put()
    await waitFor(() => expect(saveWorkingCopy.mock.calls.at(-1)?.[1].draft.furniture).toEqual([bed]), { timeout: 3000 })
    const kept = structuredClone(draft())
    cleanup()
    fetchWorkingCopy.mockResolvedValue({ version: 3, draft: kept })
    await open()
    expect(furniture()).toEqual([bed])
    press('Undo'); expect(furniture()).toEqual([])
    cleanup()
    fetchWorkingCopy.mockResolvedValue({ version: 3, draft: Object.fromEntries(Object.entries(kept).filter(([list]) => list !== 'furniture')) })
    await open()
    expect(furniture()).toEqual([])
    put(); expect(furniture()).toEqual([bed])
  })
  it('is kept when a plan is analyzed again, and a plan without furniture is sent as before', async () => {
    plan((_payload, copy) => { copy.draft_review = { symbols: [], furniture: [bed] } })
    await open()
    expect(furniture()).toEqual([bed])
    expect((await save()).furniture).toEqual([bed])
    cleanup(); plan()
    await open()
    pick('symbol', 'symbol-0001'); type('Type', '9')
    expect(await save()).not.toHaveProperty('furniture')
  })
  it('can be looked at, but not changed, by someone who is not the designer', async () => {
    plan((_payload, copy) => { copy.routing_context = { pixels_per_meter: 50 }; copy.draft_review = { symbols: [], furniture: [bed] } })
    await open({ session: { user: { role: 'ADMIN' } } })
    pick('furniture', 'furniture-0001')
    expect(screen.getByLabelText('Type').matches(':disabled')).toBe(true)
    for (const name of ['Copy', 'Remove', 'Move', 'Turn to the right']) expect(screen.queryByRole('button', { name })).toBeNull()
  })
})

describe('devices the placement rules suggest', () => {
  // Made up for the test. VED enters the real rules.
  const rule = { version: 3, id: 'made-up', description: 'One in each corner, made up', source: 'Test', status: 'reference' }, other = { ...rule, id: 'garage', description: 'Garage rule, made up', status: 'confirmed' }
  const made = [1, 2, 3].map(number => ({ id: `manual-symbol-000${number}`, disposition: 'unresolved', center: { x: number * 30, y: 60 }, symbol_legend_id: 9, rule }))
  const answer = { version: 3, proposed_symbols: made, rules: [{ rule, count: 3, notes: [] }, { rule: other, count: 0, notes: ['No room on this plan has “garage” in its name.'] }] }
  const waiting = () => shown.flat.draft.proposals.map(item => item.id), placed = () => shown.flat.draft.symbols.filter(symbol => symbol.id.startsWith('manual-')).map(symbol => symbol.id)
  async function suggest() {
    press('Add a device'); press('Suggest devices for the rooms')
    fireEvent.click(await screen.findByRole('button', { name: 'Show all 3 on the plan' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }
  beforeEach(() => { suggestPlacement.mockReset().mockResolvedValue(structuredClone(answer)) })

  it('shows what each rule gives first, and puts nothing on the plan until it is asked to', async () => {
    await open()
    press('Add a device'); press('Suggest devices for the rooms')
    const dialog = await screen.findByRole('dialog', { name: 'Suggested devices' })
    expect(await within(dialog).findByText('One in each corner, made up')).toBeTruthy()
    expect(within(dialog).getByText('Reference, not confirmed yet')).toBeTruthy()
    expect(within(dialog).getByText('No room on this plan has “garage” in its name.')).toBeTruthy()
    expect(suggestPlacement.mock.calls[0].slice(0, 2)).toEqual([3, expect.objectContaining({ candidate_run_id: record.candidate_run_id, first_number: 1 })])
    fireEvent.click(within(dialog).getByText('Close'))
    expect(waiting()).toEqual([])
  })
  it('keeps suggestions apart from the devices until each has an answer, with undo', async () => {
    await open()
    await suggest()
    expect([waiting().length, placed().length]).toEqual([3, 0])
    fireEvent.click(document.querySelector('[data-item="manual-symbol-0002"]'))
    expect(screen.getByText('One in each corner, made up')).toBeTruthy()
    expect(screen.getByText(/has not confirmed it yet/)).toBeTruthy()
    press('Yes, add it')
    expect([waiting(), placed()]).toEqual([['manual-symbol-0001', 'manual-symbol-0003'], ['manual-symbol-0002']])
    act(() => shown.flat.onDeleteSymbol('manual-symbol-0001'))
    expect([waiting(), placed()]).toEqual([['manual-symbol-0003'], ['manual-symbol-0002']])
    press('Undo'); press('Undo')
    expect([waiting().length, placed().length]).toEqual([3, 0])
    press('Add all suggested devices')
    expect([waiting(), placed()]).toEqual([[], made.map(item => item.id)])
  })
  it('saves them as suggestions, keeps them while nobody saves, and gives the next device a number of its own', async () => {
    withBOM({ planning: { allowed_symbol_legend_ids: [9] } })
    await open()
    await suggest()
    await waitFor(() => expect(saveWorkingCopy.mock.lastCall[1].draft.proposals).toHaveLength(3), { timeout: 2000 })
    await save()
    const body = savePlanReview.mock.lastCall[1]
    expect(body.proposed_symbols).toEqual(made)
    expect(body.symbols.map(symbol => symbol.id)).toEqual(['symbol-0001'])
    expect(waiting()).toHaveLength(3)
    press('Add a device'); press('Find another device')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Approved light/ }))
    act(() => shown.flat.onPlaceDevice({ x: 200, y: 200 }))
    expect(placed()).toEqual(['manual-symbol-0004'])
    pick('proposal', 'manual-symbol-0001')
    press('Remove all 3')
    await save()
    expect(savePlanReview.mock.lastCall[1]).not.toHaveProperty('proposed_symbols')
  })
  it('sends the plan without them and says so', async () => {
    plan(payload => { payload.symbols.items = [] })
    await open()
    await suggest()
    press('Send for review')
    expect(within(screen.getByRole('dialog')).getByText('3 without your answer. They are not part of what you send.')).toBeTruthy()
  })
  it('says why nothing can be suggested', async () => {
    suggestPlacement.mockRejectedValue(new PlanInterpretationApiError('VED has no placement rules yet.', 409, 'NO_PLACEMENT_RULES'))
    await open()
    press('Add a device'); press('Suggest devices for the rooms')
    expect((await screen.findByRole('alert')).textContent).toBe('VED has no placement rules yet.')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('what the placement rules say about a placed device', () => {
  const rule = { version: 3, id: 'made-up', description: 'Made up: one beside the sink', source: 'Test', status: 'reference' }
  async function place() {
    withBOM({ planning: { allowed_symbol_legend_ids: [9] } })
    await open()
    press('Add a device'); press('Find another device')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Approved light/ }))
    act(() => shown.flat.onPlaceDevice({ x: 200, y: 200 }))
  }
  afterEach(() => { fetchPlacementHints.mockReset().mockResolvedValue([]) })

  it('shows the rule in the device’s card and lets the designer carry on', async () => {
    fetchPlacementHints.mockResolvedValue([rule])
    await place()
    const hint = await screen.findByRole('region', { name: 'VED’s placement rules' })
    expect(within(hint).getByText('Made up: one beside the sink')).toBeTruthy()
    expect(within(hint).getByText('Reference, not confirmed yet')).toBeTruthy()
    expect(fetchPlacementHints.mock.calls[0].slice(0, 2)).toEqual([3, { symbol_legend_id: 9, room_name: null }])
    act(() => shown.flat.onPlaceDevice({ x: 240, y: 200 }))
    expect((await save()).symbols).toHaveLength(3)
  })
  it('shows nothing without a rule, without an answer, or for a device the software found', async () => {
    fetchPlacementHints.mockRejectedValue(new Error('offline'))
    await place()
    await waitFor(() => expect(fetchPlacementHints).toHaveBeenCalled())
    expect(screen.queryByRole('region', { name: 'VED’s placement rules' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    fetchPlacementHints.mockClear()
    pick('symbol', 'symbol-0001')
    expect(fetchPlacementHints).not.toHaveBeenCalled()
  })
})

describe('walls', () => {
  const corner = payload => payload.walls.items.push({ id: 'wall-0002', start: { x: 100, y: 10 }, end: { x: 100, y: 200 } })
  it('gives a wall an exact length, and the walls joined to it follow', async () => {
    const source = plan((payload, copy) => { copy.routing_context = { pixels_per_meter: 100 }; corner(payload) }), view = await open()
    const heading = words => expect(screen.getByRole('heading', { name: 'Wall' }).parentElement.textContent).toMatch(words)
    pick('wall', 'wall-0001')
    type('Exact length', '2')
    press('Set the length')
    heading(/2 m long/)
    press('Undo')
    heading(/0\.9 m long/)
    press('Redo')
    heading(/2 m long/)
    type('Height, m', '2.5')
    type('Thickness, m', '0.2')
    const body = await save()
    expect(body.walls[0]).toMatchObject({ start: { x: 10, y: 10 }, end: { x: 210, y: 10 }, height_meters: 2.5, thickness_meters: .2 })
    expect(body.walls[1].start).toEqual(body.walls[0].end)
    await reopen(view, { routing_context: source.routing_context, candidate: source.candidate })
    pick('wall', 'wall-0001')
    heading(/2 m long/)
    expect(value('Height, m')).toBe('2.5')
    expect(source.candidate.payload.walls.items[0].end.x).toBe(100)
  })
  it('moves a corner that two walls share as one step, and keeps it', async () => {
    plan(corner)
    const view = await open()
    act(() => shown.flat.onUpdateWall({ ...draft().walls[0], end: { x: 100, y: 20 } }))
    const body = await save()
    expect(body.walls[1]).toMatchObject({ start: { x: 100, y: 20 }, end: { x: 100, y: 200 } })
    await reopen(view)
    expect(draft().walls.map(({ start, end }) => [start, end])).toEqual(body.walls.map(({ start, end }) => [start, end]))
  })
  it('waits for someone to draw a wall instead of putting one in the middle', async () => {
    await open()
    press('Draw a wall')
    expect(shown.flat.tool).toBe('draw')
    expect(counts()).toEqual([1, 1, 1])
    act(() => shown.flat.onAddWall({ start: { x: 20, y: 200 }, end: { x: 80, y: 200 } }))
    expect(draft().walls.at(-1)).toMatchObject({ id: 'manual-wall-0001', disposition: 'added' })
    expect(shown.flat.tool).toBe('draw') // The next wall goes on from here.
  })
  it('ends what was started when someone takes another tool', async () => {
    await open()
    press('Draw a wall')
    const before = shown.flat.editingSession
    press('Draw a wire')
    expect(shown.flat.editingSession).not.toBe(before)
  })
})

describe('wires', () => {
  const both = ['2d', '3d']
  const show = async view => { if (view === '3d') await solid() }

  it('draws a wire along the chosen place, and undo, saving and opening again keep it right', async () => {
    const source = plan(payload => payload.walls.items.push({ id: 'wall-0002', start: { x: 50, y: 10 }, end: { x: 100, y: 10 } }, { id: 'wall-0003', start: { x: 50, y: 15 }, end: { x: 50, y: 80 } })), original = structuredClone(source)
    const view = await open()
    press('Draw a wire')
    type('Runs along', 'concealed_in_ceiling')
    const points = [{ x: 20, y: 30 }, { x: 80, y: 30 }], live = () => draft().wirings.filter(wire => wire.disposition !== 'rejected').length
    act(() => shown.flat.onAddWire(points))
    expect(live()).toBe(1)
    press('Undo')
    expect(live()).toBe(0)
    expect((await save()).walls[1].disposition).toBe('accepted') // The walls were tidied up without being asked about.
    act(() => shown.flat.onAddWire(points))
    const body = await save()
    expect(body.walls).toHaveLength(3)
    expect(body.walls[2].start).toEqual({ x: 50, y: 15 })
    expect(body.observed_wiring).toEqual([{ id: 'manual-wiring-0001', points, disposition: 'added', completeness: 'partial', elevation_meters: null, path_origin: 'manual', device_attachments: [], network_lineage: ['manual-wiring-0001'],
      vertex_ids: ['manual-wiring-0001:vertex:0', 'manual-wiring-0001:vertex:1'], installation_method: 'concealed_in_ceiling', line_style: 'solid', wiring_legend_id: null, wiring_legend_name: null }])
    await reopen(view)
    expect(live()).toBe(1)
    expect(source).toEqual(original)
  })
  it('draws a wire below the floor as a dashed line', async () => {
    await open()
    press('Draw a wire')
    expect(value('Runs along')).toBe('unknown') // There is no other wire to follow.
    type('Runs along', 'concealed_under_floor')
    act(() => shown.flat.onAddWire([{ x: 20, y: 30 }, { x: 80, y: 30 }]))
    expect((await save()).observed_wiring[0]).toMatchObject({ installation_method: 'concealed_under_floor', line_style: 'dashed', elevation_meters: null, disposition: 'added' })
  })
  it('keeps a wall and a wire drawn in 3D, with undo and redo, at the height they were drawn', async () => {
    const view = await open()
    await solid()
    press('Draw a wire')
    act(() => shown.solid.onAddWire([{ x: 20, y: 30 }, { x: 80, y: 30 }, { x: 80, y: 90 }], undefined, { elevation_meters: 14.8 }))
    press('Undo'); press('Redo')
    press('Draw a wall')
    act(() => shown.solid.onAddWall({ start: { x: 120, y: 30 }, end: { x: 150, y: 70 }, height_meters: 3, thickness_meters: .2 }))
    const body = await save()
    expect(body.observed_wiring).toMatchObject([{ elevation_meters: 14.8, path_origin: 'manual', points: [{ x: 20, y: 30 }, { x: 80, y: 30 }, { x: 80, y: 90 }] }])
    expect(body.walls.at(-1)).toMatchObject({ start: { x: 120, y: 30 }, end: { x: 150, y: 70 }, height_meters: 3, thickness_meters: .2 })
    await reopen(view)
    pick('wiring', 'manual-wiring-0001')
    expect(value('Height in the building, m')).toBe('14.8')
  })
  it('will not change between 2D and 3D while a wire is half drawn', async () => {
    await open()
    press('Draw a wire')
    act(() => shown.flat.onDrawingPendingChange(true))
    expect(screen.getByRole('button', { name: 'View 3D' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Draw a wall' }).disabled).toBe(true)
    act(() => shown.flat.onDrawingPendingChange(false))
    expect(screen.getByRole('button', { name: 'View 3D' }).disabled).toBe(false)
  })
  it.each(both)('joins the end of a wire to a device in %s, exactly at the device', async view => {
    const source = plan(payload => { payload.symbols.items[0].center = { x: 50.125, y: 50.75 }; wires({ id: 'segment-0001', points: [{ x: 10, y: 20 }, { x: 30, y: 20 }] })(payload) }), page = await open()
    await show(view)
    pick('wiring', 'segment-0001')
    type('Starts at', 'symbol-0001')
    expect(value('Starts at')).toBe('symbol-0001')
    press('Undo')
    expect(value('Starts at')).toBe('')
    press('Redo')
    expect(value('Starts at')).toBe('symbol-0001')
    const body = await save()
    expect(body.observed_wiring[0]).toMatchObject({ points: [{ x: 50.125, y: 50.75 }, { x: 30, y: 20 }], device_attachments: [{ symbol_id: 'symbol-0001', point_index: 0 }] })
    expect(body.symbols[0].center).toEqual({ x: 50.125, y: 50.75 })
    await reopen(page, { candidate: source.candidate })
    pick('wiring', 'segment-0001')
    expect(value('Starts at')).toBe('symbol-0001')
    press('Take it off this device')
    expect(value('Starts at')).toBe('')
    expect(source.candidate.payload.observed_routes.segments[0].points[0]).toEqual({ x: 10, y: 20 })
  })
  it.each(both)('joins one wire to another in %s, moves them together and takes them apart', async view => {
    const source = plan(wires({ id: 'segment-0001', points: [{ x: 0, y: 20 }, { x: 100, y: 20 }] }, { id: 'segment-0002', points: [{ x: 50, y: 70 }, { x: 50, y: 120 }] })), page = await open()
    await show(view)
    pick('wiring', 'segment-0002')
    const apart = () => screen.queryByRole('button', { name: 'Take it off the other wire' })
    act(() => shown.flat.onMoveWirePoint('segment-0002', 0, { x: 50, y: 20 }, { kind: 'junction', wireId: 'segment-0001', segmentIndex: 0, t: .5, point: { x: 50, y: 20 } }))
    expect(apart()).toBeTruthy()
    press('Undo')
    expect(apart()).toBeNull()
    press('Redo')
    type('Start, X', '60')
    const wired = (await save()).observed_wiring
    expect(wired[0].points).toEqual([{ x: 0, y: 20 }, { x: 60, y: 20 }, { x: 100, y: 20 }])
    expect(wired[1].points[0]).toEqual({ x: 60, y: 20 })
    expect(wired[0].junction_attachments[0].junction_id).toBe(wired[1].junction_attachments[0].junction_id)
    await reopen(page, { candidate: source.candidate })
    pick('wiring', 'segment-0002')
    fireEvent.click(apart())
    expect(apart()).toBeNull()
  })
  it('keeps a corner that was moved in 3D', async () => {
    const source = plan(wires({ id: 'segment-0001', points: [{ x: 10, y: 20 }, { x: 30, y: 20 }] })), view = await open()
    await solid()
    act(() => shown.solid.onSelect({ kind: 'wiring', id: 'segment-0001' }))
    act(() => shown.solid.onMoveWirePoint('segment-0001', 1, { x: 70, y: 30 }))
    expect((await save()).observed_wiring).toMatchObject([{ id: 'segment-0001', points: [{ x: 10, y: 20 }, { x: 70, y: 30 }], disposition: 'corrected', completeness: 'partial', elevation_meters: null }])
    await reopen(view)
    pick('wiring', 'segment-0001')
    expect([value('End, X'), value('End, Y')]).toEqual(['70', '30'])
    expect(source.candidate.payload.observed_routes.segments[0].points[1]).toEqual({ x: 30, y: 20 })
  })
  it('remembers that a wire was removed, and undo brings it back', async () => {
    const source = plan(wires({ id: 'segment-0001', points: [{ x: 10, y: 20 }, { x: 30, y: 20 }] })), view = await open()
    pick('wiring', 'segment-0001')
    type('End, X', '50')
    expect((await save()).observed_wiring).toMatchObject([{ id: 'segment-0001', points: [{ x: 10, y: 20 }, { x: 50, y: 20 }], disposition: 'corrected' }])
    press('Remove')
    expect(screen.queryByLabelText('Runs along')).toBeNull()
    press('Undo')
    expect(draft().wirings[0].disposition).toBe('corrected')
    press('Redo')
    expect((await save()).observed_wiring[0]).toMatchObject({ disposition: 'rejected', points: [{ x: 10, y: 20 }, { x: 50, y: 20 }] })
    await reopen(view)
    press('Lists')
    type('What to list', 'wiring')
    expect(document.querySelector('[data-item="segment-0001"]')).toBeNull()
    expect(source.candidate.payload.observed_routes.segments[0].points[1].x).toBe(30)
  })
  it('keeps a suggested wire apart from the ones on the drawing when it is changed', async () => {
    plan((_payload, copy) => { copy.generated_wiring = [{ id: 'manual-route-0001', disposition: 'unresolved', points: [{ x: 20, y: 30 }, { x: 80, y: 30 }], completeness: 'partial', elevation_meters: null, algorithm: 'astar', source_device_id: 'symbol-0001', target_id: 'symbol-0002', target_kind: 'device' }] })
    const view = await open()
    pick('wiring', 'manual-route-0001')
    expect(screen.getByText('Suggested by the software')).toBeTruthy()
    type('Start, X', '25')
    const body = await save()
    expect(body.observed_wiring).toEqual([])
    expect(body.generated_wiring).toMatchObject([{ algorithm: 'astar', points: [{ x: 25, y: 30 }, { x: 80, y: 30 }] }])
    expect(body.generated_wiring[0]).not.toHaveProperty('origin')
    await reopen(view)
    expect(draft().wirings).toHaveLength(1)
  })
  it('lets a joined wire follow its device and keeps what was saved about it', async () => {
    const source = plan((payload, copy) => { copy.review = { revision_number: 3, walls: [{ ...payload.walls.items[0], disposition: 'accepted' }], rooms: [], symbols: [{ id: 'symbol-0001', disposition: 'unresolved', center: { x: 50, y: 50 }, symbol_legend_id: null }],
      observed_wiring: [{ id: 'wiring-0001', disposition: 'unresolved', points: [{ x: 10, y: 10 }, { x: 50, y: 50 }], completeness: 'partial' }], openings: [], panels: [], scale_evidence: [], checklist: { symbols: 'pending', observed_wiring: 'pending' } } })
    await open()
    act(() => shown.flat.onUpdateSymbol({ ...draft().symbols[0], center: { x: 85, y: 65 } }))
    expect(await save()).toMatchObject({ expected_revision_number: 3, checklist: source.review.checklist,
      observed_wiring: [{ ...source.review.observed_wiring[0], disposition: 'corrected', points: [{ x: 10, y: 10 }, { x: 85, y: 65 }], device_attachments: [{ symbol_id: 'symbol-0001', point_index: 1 }] }] })
  })
})

describe('saving and sending', () => {
  it('brings back what was changed and not saved before a reload, and Undo returns to the saved plan', async () => {
    await open()
    const saved = structuredClone(draft())
    cleanup()
    fetchWorkingCopy.mockResolvedValue({ version: 3, draft: { ...saved, symbols: [] } })
    await open()
    expect(draft().symbols).toEqual([])
    expect(shown.flat.notice.text).toMatch(/^Your changes are back/)
    expect(screen.getByText('Auto saved')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save draft' }).disabled).toBe(false)
    press('Undo')
    expect(draft()).toEqual(saved)
    expect(savePlanReview).not.toHaveBeenCalled()
  })
  it('opens the saved plan when the kept changes cannot be read, and never asks for them without a designer', async () => {
    fetchWorkingCopy.mockRejectedValue(new Error('offline'))
    await open()
    expect(draft().symbols).toHaveLength(1)
    cleanup(); fetchWorkingCopy.mockClear()
    await open({ session: { user: { role: 'ADMIN' } } })
    expect(fetchWorkingCopy).not.toHaveBeenCalled()
  })
  it('saves a new version each time and says which', async () => {
    await open()
    expect(shown.flat.notice).toBeNull()
    pick('symbol', 'symbol-0001')
    type('Type', '9')
    const body = await save()
    expect(savePlanReview.mock.calls[0][0]).toBe(3)
    expect(body.symbols).toEqual([expect.objectContaining({ id: 'symbol-0001', symbol_legend_id: 9 })])
    expect(shown.flat.notice.text).toBe('Saved as version 1.')
    expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull() // Nothing is left to save.
    type('Height, m', '1.2')
    expect((await save()).expected_revision_number).toBe(1)
    expect(shown.flat.notice.text).toBe('Saved as version 2.')
  })
  it('says why an old reading of the plan can no longer be saved, and keeps the work on screen', async () => {
    savePlanReview.mockRejectedValue(new PlanInterpretationApiError('The plan interpretation operation could not be completed.', 409, 'STALE_INTERPRETATION_RUN'))
    await open()
    pick('symbol', 'symbol-0001')
    type('Type', '9')
    press('Save draft')
    await waitFor(() => expect(shown.flat.notice?.text).toMatch(/This analysis has been superseded/))
    expect(draft().symbols[0].symbol_legend_id).toBe(9)
    expect(screen.getByRole('button', { name: 'Save draft' }).disabled).toBe(false)
  })
  it('saves first and then sends the plan with a note', async () => {
    await open()
    pick('symbol', 'symbol-0001')
    type('Type', '9')
    press('Send for review')
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toMatch(/Send version 1 to/)
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: ' Please check the kitchen. ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send for review' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(savePlanReview).toHaveBeenCalledOnce()
    expect(workflowRequest.mock.calls.find(([, options]) => options?.method === 'POST')).toEqual(['/projects/1/floor-plans/3/submission', { method: 'POST', body: { candidate_run_id: record.candidate_run_id, revision_number: 1, note: 'Please check the kitchen.' } }])
    expect(screen.queryByRole('button', { name: 'Send for review' })).toBeNull()
  })
  it('shows what still needs an answer before a plan is sent', async () => {
    await open()
    press('Send for review')
    expect(screen.getByRole('dialog', { name: '1 device still needs an answer' })).toBeTruthy()
    press('Show the first one')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shown.flat.selected).toMatchObject({ kind: 'symbol', id: 'symbol-0001' })
    expect(savePlanReview).not.toHaveBeenCalled()
  })
  it('keeps the dialog and says so when the plan cannot be sent, and does not save twice', async () => {
    await open()
    const usual = workflowRequest.getMockImplementation()
    workflowRequest.mockRejectedValue(new Error('The plan changed after it was saved.'))
    press('Send for review')
    press('Send anyway')
    const send = () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Send for review' }))
    send()
    expect((await screen.findByRole('alert')).textContent).toMatch(/changed after it was saved/)
    workflowRequest.mockImplementation(usual)
    send()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(submission).toMatchObject({ status: 'submitted', revision_number: 1 })
    expect(savePlanReview).toHaveBeenCalledOnce()
  })
})

describe('the way from a homerun to its panel', () => {
  const device = (id, symbol_legend_id, x) => ({ id, disposition: 'added', center: { x, y: 200 }, symbol_legend_id })
  const route = (from, to) => ({ id: 'manual-route-0001', disposition: 'unresolved', assignment_state: 'unresolved', algorithm: 'astar', source_device_id: 'manual-symbol-0002', target_id: 'manual-symbol-0001', target_kind: 'device',
    installation_method: 'unknown', line_style: 'unknown', completeness: 'partial', elevation_meters: null, points: [{ x: from, y: 200 }, { x: to, y: 200 }], device_attachments: [{ symbol_id: 'manual-symbol-0002', point_index: 0, terminal_id: 'design-anchor' }] })
  const shownWay = () => shown.flat.draft.wirings.find(wire => wire.id === 'manual-route-0001')?.points.map(point => point.x)
  const movePanel = x => act(() => shown.flat.onUpdateSymbol({ ...shown.flat.draft.symbols.find(symbol => symbol.id === 'manual-symbol-0001'), center: { x, y: 200 } }))
  let answers
  beforeEach(() => {
    fetchSymbolLegends.mockResolvedValue([{ id: 21, class_id: 21, name: 'Panelboard' }, { id: 22, class_id: 22, name: 'Homerun direct to panelboard' }])
    plan((payload, copy) => { copy.draft_review = { symbols: [device('manual-symbol-0001', 21, 300), device('manual-symbol-0002', 22, 100)] }; copy.generated_wiring = [route(100, 300)] })
    answers = []
    fetchHomerunRoutes.mockReset().mockImplementation((_id, body, { signal }) => new Promise((resolve, reject) => answers.push({ body, signal, resolve, reject })))
  })
  const asked = count => waitFor(() => expect(answers).toHaveLength(count))
  const settle = (index, ...ends) => act(async () => answers[index].resolve({ routes: [route(...ends)], dropped: [], joined: [], notes: [] }))

  it('follows a moved panel without a save, never takes a late answer, and goes back with one Undo', async () => {
    await open()
    expect(shownWay()).toEqual([100, 300])
    expect(answers).toHaveLength(0) // The server worked it out when the plan was opened.
    movePanel(350)
    await asked(1)
    expect(answers[0].body).toMatchObject({ candidate_run_id: record.candidate_run_id, symbols: [{ center: { x: 350 } }, {}] })
    movePanel(380)
    expect(answers[0].signal.aborted).toBe(true)
    await asked(2)
    await settle(1, 100, 380)
    await settle(0, 100, 350)
    expect(shownWay()).toEqual([100, 380])
    press('Undo'); expect(shownWay()).toEqual([100, 350])
    press('Undo'); expect(shownWay()).toEqual([100, 300])
    expect(savePlanReview).not.toHaveBeenCalled()
  })
  it('redraws once for one change, and says so when the server cannot be reached', async () => {
    await open()
    movePanel(350)
    await asked(1)
    act(() => shown.flat.onSelect({ kind: 'symbol', id: 'manual-symbol-0002' }))
    expect(screen.getByText('Working it out…')).toBeTruthy()
    await act(async () => answers[0].reject(new PlanInterpretationApiError('No connection')))
    press('Try again')
    await asked(2)
    await settle(1, 100, 350)
    expect(screen.queryByText('Working it out…')).toBeNull()
    await act(() => new Promise(resolve => setTimeout(resolve, 400)))
    expect(answers).toHaveLength(2)
  })
  it('is asked for as soon as a missing panel is placed from the card of the homerun', async () => {
    withBOM({ planning: { allowed_symbol_legend_ids: [21, 22] } })
    plan((payload, copy) => { copy.draft_review = { symbols: [device('manual-symbol-0002', 22, 100)] } })
    await open()
    pick('symbol', 'manual-symbol-0002')
    press('Place the panel')
    expect(shown.flat).toMatchObject({ tool: 'place-device', placementPresentation: { name: 'Panelboard' } })
    act(() => shown.flat.onPlaceDevice({ x: 300, y: 200 }))
    await asked(1)
    expect(answers[0].body.symbols.at(-1)).toMatchObject({ symbol_legend_id: 21, center: { x: 300, y: 200 } })
  })
  it('goes away with its panel', async () => {
    await open()
    act(() => shown.flat.onDeleteSymbol('manual-symbol-0001'))
    expect(shownWay()).toBeUndefined()
    press('Undo'); expect(shownWay()).toEqual([100, 300])
  })
})
