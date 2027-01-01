/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PlanView3D } from './PlanView3D.jsx'
import { savePicture } from './savePicture.js'

const seen = vi.hoisted(() => ({ props: null, view: null }))
vi.mock('./savePicture.js', async original => ({ ...await original(), savePicture: vi.fn() }))
vi.mock('./StudioCanvas.jsx', () => ({ StudioCanvas: props => { seen.props = props; return <section data-viewer-3d tabIndex={0} aria-label={props.label}/> } }))
beforeEach(() => { seen.view = Object.fromEntries(['overview', 'turn', 'zoom', 'top'].map(name => [name, vi.fn()])) })
afterEach(() => { cleanup(); vi.clearAllMocks() })

const scene = { unitsPerMeter: 2, symbols: [], walls: [], rooms: [] }, press = name => fireEvent.click(screen.getByRole('button', { name }))
function open(props) {
  render(<PlanView3D scene={scene} presentations={{}} name="Lakeside cottage" {...props}/>)
  act(() => { seen.props.controlsRef.current = seen.view; seen.props.onControlsReady() })
}

it('looks like the editor, and nothing in it can be moved or changed', () => {
  open()
  expect(seen.props).toMatchObject({ signs: true, wallTop: 2.8 })
  expect(Object.keys(seen.props).filter(name => /^on(Select|Move|Update|Add|Ask)/.test(name))).toEqual([])
  expect(seen.view.overview).toHaveBeenCalledOnce()
})
it('starts at night with its lamps on, switches the lamp that is clicked, and zooms to that one', () => {
  seen.view.visit = vi.fn()
  const lamp = { id: 'l1', position: [0, 2.5, 0], presentation: { family: 'round-light' } }
  open({ scene: { ...scene, symbols: [lamp, { ...lamp, id: 'l2' }] } })
  expect(screen.queryByRole('button', { name: 'Zoom to the light' })).toBeNull()
  expect(seen.props).toMatchObject({ night: true, lights: { all: true, except: [] } })
  act(() => seen.props.onSwitchLight('l1'))
  expect(seen.props.lights).toEqual({ all: true, except: ['l1'] })
  expect(screen.getByRole('button', { name: 'All lights' }).getAttribute('aria-pressed')).toBe('false')
  press('All lights')
  expect(seen.props.lights).toEqual({ all: true, except: [] })
  expect(screen.queryByRole('button', { name: /^Light o/ })).toBeNull()
  press('Zoom to the light')
  expect(seen.view.visit).toHaveBeenCalledOnce()
  expect(seen.props.lights).toEqual({ all: true, except: [] })
  press('Night')
  expect(seen.props).toMatchObject({ night: false, lights: { all: false, except: [] } })
})
it('turns, zooms and shows the whole walls', () => {
  open()
  press('Turn left'); press('Zoom in')
  expect(seen.view.turn).toHaveBeenCalledWith(-Math.PI / 4)
  expect(seen.view.zoom).toHaveBeenCalledWith(1.3)
  press('Full height walls')
  expect(seen.props.wallTop).toBeNull()
  expect(screen.getByRole('button', { name: 'Full height walls' }).getAttribute('aria-pressed')).toBe('true')
})
it('goes to the top view and back', () => {
  open()
  press('Top view')
  expect(seen.view.top).toHaveBeenCalledOnce()
  press('Top view')
  expect(seen.view.overview).toHaveBeenCalledTimes(2)
  press('Top view'); press('Reset view')
  expect(screen.getByRole('button', { name: 'Top view' }).getAttribute('aria-pressed')).toBe('false')
})
it('turns with the arrow keys, but leaves keys with Ctrl to the browser', () => {
  open()
  const plan = screen.getByRole('region', { name: 'The plan in 3D' })
  fireEvent.keyDown(plan, { key: 'ArrowRight' }); fireEvent.keyDown(plan, { key: '-', ctrlKey: true }); fireEvent.keyDown(plan, { key: 'a' })
  expect(seen.view.turn).toHaveBeenCalledExactlyOnceWith(Math.PI / 12)
  expect(seen.view.zoom).not.toHaveBeenCalled()
})
it('says when sizes are estimates, on the page and on the saved picture', async () => {
  open({ estimated: true })
  expect(screen.getByText(/The sizes in this view are estimates/)).toBeTruthy()
  press('Save as a picture')
  expect(savePicture.mock.calls[0][1]).toBe('Lakeside cottage. Planning picture with estimated sizes. The floors are only for show. Not an approved electrical plan.')
  savePicture.mockRejectedValueOnce(new Error('no canvas')); press('Save as a picture')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('The picture could not be saved. Try again.'))
})
it('shows sample furniture that can be put away, and says that it is a sample', async () => {
  const furniture = [{ kind: 'sofa', center: { x: 1, y: 1 }, turn_degrees: 0, room: 'r' }], words = 'The furniture is a sample and is not part of the plan.', note = () => screen.queryByText(new RegExp(words))
  open({ scene: { ...scene, furniture } })
  expect(seen.props.furniture).toBe(furniture)
  expect(note()).toBeTruthy()
  press('Save as a picture')
  expect(savePicture.mock.calls[0][1]).toContain(words)
  press('Sample furniture')
  expect(seen.props.furniture).toEqual([])
  expect(note()).toBeNull()
  press('Save as a picture')
  expect(savePicture.mock.calls[1][1]).not.toContain('furniture')
  press('Sample furniture')
  act(() => seen.props.onSlow())
  expect(seen.props.furniture).toEqual([])
  expect(screen.getByText(/turned off to keep the view smooth/)).toBeTruthy()
})
it('has no furniture switch when a plan has none', () => {
  open()
  expect(screen.queryByRole('button', { name: 'Sample furniture' })).toBeNull()
})
it('shows the furniture of the plan too, keeps it when the samples are too much, and puts all of it away with one button', async () => {
  const placedFurniture = [{ id: 'furniture-0001', kind: 'sofa', center: { x: 1, y: 1 }, turn_degrees: 0 }], both = { ...scene, placedFurniture, furniture: [{ kind: 'bed_double', center: { x: 1, y: 1 }, turn_degrees: 0, room: 'r' }] }, shown = () => [seen.props.scene.placedFurniture.length, seen.props.furniture.length]
  open({ scene: both })
  expect(shown()).toEqual([1, 1]); expect(seen.props.scene).toBe(both)
  expect(screen.getByText(/The floors and the furniture are only for show. Some of the furniture is a sample and is not part of the plan./)).toBeTruthy()
  act(() => seen.props.onSlow()); expect(shown()).toEqual([1, 0])
  expect(screen.getByText(/The sample furniture was turned off to keep the view smooth/)).toBeTruthy()
  press('Save as a picture'); expect(savePicture.mock.calls[0][1]).toBe('Lakeside cottage. Planning picture. The floors and the furniture are only for show. Not an approved electrical plan.')
  press('Furniture'); expect(shown()).toEqual([0, 0]); expect(screen.getByRole('button', { name: 'Furniture' }).getAttribute('aria-pressed')).toBe('false')
  press('Furniture'); expect(shown()).toEqual([1, 1])
})
