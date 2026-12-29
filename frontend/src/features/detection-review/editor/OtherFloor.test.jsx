// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchOtherFloors, saveFloorHeight } from '../../../api/planInterpretation.js'
import { fetchReviewImage } from '../../../api/reviewImages.js'
import { FloorHeightDialog, OtherFloorDialog, OtherFloorWay } from './OtherFloor.jsx'

vi.mock('../../../api/planInterpretation.js', async () => ({ ...await vi.importActual('../../../api/planInterpretation.js'), fetchOtherFloors: vi.fn(), saveFloorHeight: vi.fn() }))
vi.mock('../../../api/reviewImages.js', async () => ({ ...await vi.importActual('../../../api/reviewImages.js'), fetchReviewImage: vi.fn() }))

const BELOW = { floor_plan_id: 9, floor_plan_page_id: 19, processing_job_id: 29, floor_name: 'Basement', plan_name: 'Basement power', height_difference_meters: null, width: 400, height: 300, panels: [{ id: 'p1', name: 'LP', center: { x: 300, y: 200 } }, { id: 'p2', name: 'PP', center: { x: 50, y: 60 } }] }
const symbols = [{ id: 'm1', center: { x: 100, y: 100 }, disposition: 'added' }, { id: 'm2', center: { x: 120, y: 100 }, disposition: 'added' }]
const make = more => ({ canEdit: true, draft: { symbols, wirings: [], walls: [], rooms: [] }, pushDraft: vi.fn(), setScaleRevision: vi.fn(), openScale: vi.fn(),
  state: { image: { src: 'blob:here' }, project: { id: 1 }, record: { floor_plan_id: 3, candidate: { payload: { source_plane: { width_pixels: 200, height_pixels: 100 } } } } }, ...more })
const picker = name => screen.getByRole('group', { name: new RegExp(`^${name}`) })
/** The drawings have no size here, so each is given one: a click then has a place. */
function click(name, x, y, size) {
  const paper = picker(name).querySelector('[data-place-picker]')
  paper.getBoundingClientRect = () => ({ left: 0, top: 0, width: size[0], height: size[1] })
  fireEvent.click(paper, { clientX: x, clientY: y })
}

beforeEach(() => {
  fetchOtherFloors.mockReset().mockResolvedValue({ floor_name: 'Ground floor', plans: [BELOW] }); saveFloorHeight.mockReset().mockResolvedValue(null)
  fetchReviewImage.mockReset().mockResolvedValue(new Blob(['x'])); URL.createObjectURL = vi.fn(() => 'blob:there'); URL.revokeObjectURL = vi.fn()
})
afterEach(cleanup)

it('asks for the panel and for one place on both plans, and never fills them in itself', async () => {
  const editor = make(), close = vi.fn()
  render(<OtherFloorDialog editor={editor} mark={symbols[0]} others={[symbols[1]]} onClose={close}/>)
  const panel = await screen.findByRole('combobox', { name: 'Panel' }), use = screen.getByRole('button', { name: 'Use this way' })
  expect([...panel.options].map(option => option.text)).toEqual(['Not chosen', 'LP on Basement', 'PP on Basement'])
  expect(use.disabled).toBe(true)
  fireEvent.change(panel, { target: { value: '0' } })
  click('Ground floor', 50, 25, [100, 50])
  expect(use.disabled).toBe(true)
  click('Basement', 100, 75, [200, 150])
  await waitFor(() => expect(fetchReviewImage).toHaveBeenCalledWith(9, 29, expect.anything()))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Also for the other homerun not accepted yet' }))
  fireEvent.click(use)
  const link = { floor_plan_id: 9, floor_plan_page_id: 19, panel_id: 'p1', center: { x: 100, y: 50 }, other_center: { x: 200, y: 150 } }
  expect(editor.pushDraft.mock.calls[0][0].symbols.map(symbol => symbol.homerun_other_floor)).toEqual([link, link])
  expect(close).toHaveBeenCalledOnce()
})

it('starts with the place of another homerun, and works with the keyboard and at the panel itself', async () => {
  const link = { floor_plan_id: 9, floor_plan_page_id: 19, panel_id: 'p2', center: { x: 40, y: 40 }, other_center: { x: 60, y: 60 } }
  const editor = make({ draft: { symbols: [symbols[0], { ...symbols[1], homerun_other_floor: link }], wirings: [], walls: [], rooms: [] } })
  render(<OtherFloorDialog editor={editor} mark={symbols[0]} onClose={vi.fn()}/>)
  expect((await screen.findByRole('combobox', { name: 'Panel' })).selectedOptions[0].text).toBe('PP on Basement')
  fireEvent.keyDown(picker('Ground floor'), { key: 'ArrowRight' })
  fireEvent.click(screen.getByRole('button', { name: 'They come through at the panel' }))
  fireEvent.click(screen.getByRole('button', { name: 'Use this way' }))
  expect(editor.pushDraft.mock.calls[0][0].symbols[0].homerun_other_floor).toEqual({ ...link, center: { x: 41, y: 40 }, other_center: { x: 50, y: 60 } })
})

it('says what to do when no other floor has a panel, and lets you try again after an error', async () => {
  fetchOtherFloors.mockResolvedValueOnce({ floor_name: 'Ground floor', plans: [{ ...BELOW, panels: [] }] })
  render(<OtherFloorDialog editor={make()} mark={symbols[0]} onClose={vi.fn()}/>)
  expect(await screen.findByText(/No other floor of this project has a plan with a power panel yet/)).toBeTruthy()
  cleanup()
  fetchOtherFloors.mockRejectedValueOnce(new Error('Could not reach VED.'))
  render(<OtherFloorDialog editor={make()} mark={symbols[0]} onClose={vi.fn()}/>)
  expect((await screen.findByRole('alert')).textContent).toBe('Could not reach VED.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('combobox', { name: 'Panel' })).toBeTruthy()
})

const part = { mark_id: 'm1', state: 'height', floor_id: 5, floor_plan_id: 9, processing_job_id: 29, floor_name: 'Basement', panel_name: 'LP', difference_meters: null }
const card = (more, props) => { const editor = make({ studioBOM: { planning: { other_floors: [{ ...part, ...more }] } } }); render(<OtherFloorWay editor={editor} mark={symbols[0]} {...props}/>); return editor }

it('asks for the height between the floors when nobody typed it, and saves it with its direction', async () => {
  const editor = card()
  expect(screen.getByRole('heading', { name: 'What is the height between this floor and Basement?' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Type the height' }))
  const height = screen.getByRole('spinbutton', { name: 'Height, m' }), save = screen.getByRole('button', { name: 'Save the height' })
  fireEvent.submit(save.form)
  expect(screen.getByRole('alert').textContent).toContain('Enter the height in meters')
  expect(saveFloorHeight).not.toHaveBeenCalled()
  fireEvent.change(height, { target: { value: '3.2' } })
  fireEvent.click(save)
  expect(screen.getByRole('alert').textContent).toBe('Say if this floor is above or below Basement.')
  expect(saveFloorHeight).not.toHaveBeenCalled()
  fireEvent.change(screen.getByRole('combobox', { name: 'This floor is' }), { target: { value: 'above' } })
  fireEvent.click(save)
  await waitFor(() => expect(editor.setScaleRevision).toHaveBeenCalled())
  expect(saveFloorHeight).toHaveBeenCalledWith(3, { otherFloorPlanId: 9, differenceMeters: 3.2 })
})

it('never guesses which floor is higher, and keeps what is known', async () => {
  const { unmount } = render(<FloorHeightDialog editor={make()} part={part} onClose={vi.fn()}/>)
  expect(screen.getByRole('combobox', { name: 'This floor is' }).value).toBe('')
  unmount()
  render(<FloorHeightDialog editor={make()} part={{ ...part, difference_meters: -3.5 }} onClose={vi.fn()}/>)
  expect(screen.getByRole('spinbutton', { name: 'Height, m' }).value).toBe('3.5')
  fireEvent.click(screen.getByRole('button', { name: 'Save the height' }))
  await waitFor(() => expect(saveFloorHeight).toHaveBeenCalledWith(3, { otherFloorPlanId: 9, differenceMeters: -3.5 }))
})

it('shows the pieces of the way, or what to do about what is missing', () => {
  const choose = vi.fn()
  card({ state: 'ok', difference_meters: 3, between_meters: 3, there_meters: 12.34 }, { onChoose: choose })
  expect(screen.getByText('Between floors', { selector: 'dt' }).nextSibling.textContent).toBe('3.0 m')
  expect(screen.getByText('On Basement').nextSibling.textContent).toBe('12.3 m')
  fireEvent.click(screen.getByRole('button', { name: 'Change the way' }))
  expect(choose).toHaveBeenCalledOnce()
  cleanup()
  card({ state: 'scale' })
  expect(screen.getByRole('link', { name: 'Open that plan' }).getAttribute('href')).toBe('#/app/projects/1/floors/5/floor-plans/9/interpretation/29?measure=scale')
  cleanup()
  const editor = card({ state: 'ceiling_here' })
  fireEvent.click(screen.getByRole('button', { name: 'Add the height' }))
  expect(editor.openScale).toHaveBeenCalledWith('heights')
  for (const state of ['panel', 'way', 'end', 'ceiling']) { cleanup(); card({ state }); expect(screen.getAllByRole('heading')).toHaveLength(1) }
})
