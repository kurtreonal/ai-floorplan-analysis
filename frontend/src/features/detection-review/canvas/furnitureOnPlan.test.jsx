/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('react-konva', () => {
  const part = kind => function Part({ children, text, ...props }) { return <div data-part={kind} data-name={props.name} ref={node => { if (node) node.konva = props }}>{text}{children}</div> }
  return Object.fromEntries(['Stage', 'Layer', 'Group', 'Image', 'Line', 'Rect', 'Circle', 'Text', 'Arrow', 'Shape'].map(kind => [kind, part(kind)]))
})
import { PlanCanvas } from '../PlanCanvas.jsx'
afterEach(cleanup)

// A room of 6.4 by 4.4 m at 50 pixels a meter, on a sheet that shows at 100%. Its walls are 20 cm thick.
const wall = (id, x1, y1, x2, y2) => ({ id, disposition: 'accepted', start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness_meters: .2 })
const walls = [wall('top', 40, 40, 360, 40), wall('right', 360, 40, 360, 260), wall('bottom', 360, 260, 40, 260), wall('left', 40, 260, 40, 40)]
const rooms = [{ id: 'room-0001', disposition: 'accepted', name: 'Bedroom', boundary: walls.map(({ start }) => start) }]
const bed = { id: 'furniture-0001', kind: 'bed_double', center: { x: 200, y: 96.75 }, turn_degrees: 0, source: 'manual' } // its back 1 cm from the top wall
const rug = { id: 'furniture-0002', kind: 'rug', center: { x: 250, y: 190 }, turn_degrees: 15, source: 'manual' }

let point
const stage = { getPointerPosition: () => point, getRelativePointerPosition: () => point, scaleX: () => 1, getAbsoluteTransform: () => ({ copy: () => ({ invert: () => ({ point: value => value }) }) }) }
const named = name => document.querySelector(`[data-name="${name}"]`)
const place = name => { const { x, y, rotation } = named(name).konva; return [x, y, rotation] }
const go = (what, x, y) => { point = { x, y }; act(() => document.querySelector('[data-part="Stage"]').konva[what]({ target: { getStage: () => stage, name: () => '' }, evt: { button: 0 } })) }
function plan(props) {
  const all = { width: 400, height: 300, draft: { walls, rooms, symbols: [], wirings: [], openings: [], furniture: [bed, rug] }, layers: { walls: true, rooms: true, furniture: true }, tool: 'select', furnitureScale: 50,
    onSelect: vi.fn(), onToolChange: vi.fn(), onAddFurniture: vi.fn(), onUpdateFurniture: vi.fn(), onTurnFurniture: vi.fn(), onDeleteFurniture: vi.fn(), ...props }
  const { rerender } = render(<PlanCanvas {...all}/>)
  return { ...all, again: more => rerender(<PlanCanvas {...all} {...more}/>) }
}
/** Something on the plan that is dragged from one point to the next. */
function drag(name, points, meanwhile) {
  let at = points[0], over = false
  const target = { getStage: () => stage, position: next => next ? at = next : at, rotation: vi.fn(), stopDrag: () => { over = true; tell('onDragEnd') } }, tell = what => act(() => named(name).konva[what]({ target }))
  point = at; tell('onDragStart')
  for (const next of points.slice(1)) { point = at = next; tell('onDragMove') }
  meanwhile?.()
  if (!over) tell('onDragEnd')
}

describe('furniture on the plan', () => {
  it('draws the symbol of exactly that piece where it stands, rugs below the rest and the room names above', () => {
    plan()
    expect(named('furniture-symbol-bed_double').konva).toMatchObject({ scaleX: 50, scaleY: 50, look: 'plain' })
    expect(place('furniture-0001')).toEqual([200, 96.75, 0])
    expect(place('furniture-0002')).toEqual([250, 190, 15])
    expect([...named('furniture').children].map(node => node.dataset.name).filter(name => name?.startsWith('furniture-0'))).toEqual(['furniture-0002', 'furniture-0001'])
    expect(named('furniture').compareDocumentPosition(named('room-measurements-room-0001')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows none when its layer is off, or when the plan has no size', () => {
    const { again } = plan()
    again({ layers: { walls: true, furniture: false } })
    expect(named('furniture')).toBeNull()
    again({ furnitureScale: null })
    expect(named('furniture')).toBeNull()
  })

  it('is chosen with a click, turned with R and removed with Delete', () => {
    const { again, onSelect, onTurnFurniture, onDeleteFurniture } = plan()
    const click = {}
    act(() => named('furniture-0001').konva.onClick(click))
    expect(onSelect).toHaveBeenCalledWith({ kind: 'furniture', id: 'furniture-0001' }, click)
    fireEvent.keyDown(window, { key: 'r' })
    expect(onTurnFurniture).not.toHaveBeenCalled()
    again({ selected: { kind: 'furniture', id: 'furniture-0001' } })
    expect(named('furniture-symbol-bed_double').konva.look).toBe('chosen')
    fireEvent.keyDown(window, { key: 'r' }); fireEvent.keyDown(window, { key: 'R', shiftKey: true }); fireEvent.keyDown(window, { key: 'r', ctrlKey: true })
    expect(onTurnFurniture.mock.calls).toEqual([[90], [-90]])
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(onDeleteFurniture).toHaveBeenCalledExactlyOnceWith('furniture-0001')
  })

  it('goes to the wall it is dragged to, and turns in the hand with R', () => {
    const { onUpdateFurniture } = plan()
    drag('furniture-0001', [{ x: 200, y: 96.75 }, { x: 230, y: 150 }, { x: 290, y: 150 }])
    expect(onUpdateFurniture).toHaveBeenLastCalledWith({ ...bed, center: { x: 303.25, y: 150 }, turn_degrees: 90 })
    drag('furniture-0001', [{ x: 200, y: 96.75 }, { x: 200, y: 150 }], () => fireEvent.keyDown(window, { key: 'r' }))
    expect(onUpdateFurniture).toHaveBeenLastCalledWith({ ...bed, center: { x: 200, y: 150 }, turn_degrees: 90 })
  })

  it('turns with its front to where the knob is pulled, and stays at its wall', () => {
    const { onUpdateFurniture, onSelect } = plan({ selected: { kind: 'furniture', id: 'furniture-0001' } })
    drag('furniture-turn', [{ x: 200, y: 180 }, { x: 260, y: 150 }, { x: 300, y: 97 }], () => expect(named('furniture-angle').textContent).toBe('270°'))
    expect(onUpdateFurniture).toHaveBeenCalledExactlyOnceWith({ ...bed, center: { x: 200, y: 83 }, turn_degrees: 270 })
    expect(onSelect).not.toHaveBeenCalled()
    expect(named('furniture-angle')).toBeNull()
  })

  it.each(['furniture-0001', 'furniture-turn'])('puts it back with Escape while %s is dragged, and keeps it chosen', name => {
    const { onUpdateFurniture, onSelect } = plan({ selected: { kind: 'furniture', id: 'furniture-0001' } })
    drag(name, [{ x: 200, y: 96.75 }, { x: 230, y: 150 }, { x: 290, y: 150 }], () => { expect(place('furniture-0001')[2]).not.toBe(0); fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(onUpdateFurniture).not.toHaveBeenCalled()
    expect(onSelect).not.toHaveBeenCalledWith(null)
    expect(place('furniture-0001')).toEqual([200, 96.75, 0])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onSelect).toHaveBeenLastCalledWith(null)
  })

  it('moves to the next click with the tool for it, as a device does', () => {
    const { onUpdateFurniture, onToolChange } = plan({ selected: { kind: 'furniture', id: 'furniture-0001' }, tool: 'move' })
    expect(screen.getByText('Click the new place for it.')).toBeTruthy()
    go('onMouseMove', 200, 210)
    expect(place('furniture-preview')).toEqual([200, 203.25, 180])
    go('onClick', 200, 210)
    expect(onUpdateFurniture).toHaveBeenCalledExactlyOnceWith({ ...bed, center: { x: 200, y: 203.25 }, turn_degrees: 180 })
    expect(onToolChange).toHaveBeenCalledWith('select')
  })

  it('moves from its own place with the arrow keys, and again from there', () => {
    const { onUpdateFurniture, again } = plan({ selected: { kind: 'furniture', id: 'furniture-0002' }, tool: 'move' }), paper = document.querySelector('[data-plan]'), press = (key, times = 1) => { for (let time = 0; time < times; time++) fireEvent.keyDown(paper, { key }) }
    paper.focus()
    press('ArrowLeft', 3); press('Enter')
    expect(onUpdateFurniture).toHaveBeenCalledExactlyOnceWith({ ...rug, center: { x: 220, y: 190 } })
    const moved = { ...rug, center: { x: 210, y: 170 } }
    again({ draft: { walls, rooms, symbols: [], wirings: [], openings: [], furniture: [bed, moved] } })
    press('ArrowDown'); press('Enter')
    expect(onUpdateFurniture).toHaveBeenLastCalledWith({ ...moved, center: { x: 210, y: 180 } })
  })

  it('can only be looked at by someone who may not change the plan', () => {
    const { again } = plan({ readOnlyPresentation: true, selected: null })
    expect(named('furniture').konva.listening).toBe(false)
    again({ readOnlyPresentation: false, selected: { kind: 'furniture', id: 'furniture-0001' }, onUpdateFurniture: undefined })
    expect(named('furniture-0001').konva.draggable).toBe(false)
    expect(named('furniture-turn')).toBeNull()
  })
})

describe('the tool that adds furniture', () => {
  const adding = props => plan({ tool: 'furniture', newFurniture: { kind: 'bed_double' }, draft: { walls, rooms, symbols: [], wirings: [], openings: [], furniture: [] }, ...props })

  it('shows the piece in its real size at the pointer, with its back to a wall nearby, and a click places it', () => {
    const { onAddFurniture } = adding()
    expect(screen.getByText('Click the plan to place: Double bed.')).toBeTruthy()
    expect(named('furniture-preview')).toBeNull()
    go('onMouseMove', 200, 160)
    expect(place('furniture-preview')).toEqual([200, 160, 0])
    go('onMouseMove', 200, 110)
    expect(place('furniture-preview')).toEqual([200, 96.75, 0])
    expect(named('furniture-symbol-bed_double').konva.scaleX).toBe(50)
    go('onClick', 200, 110)
    expect(onAddFurniture).toHaveBeenCalledExactlyOnceWith({ kind: 'bed_double', center: { x: 200, y: 96.75 }, turn_degrees: 0 })
  })

  it('turns it with R or the button, keeps that turn for the next one, and stops with Escape', () => {
    const { onAddFurniture, onToolChange } = adding()
    go('onMouseMove', 200, 110)
    fireEvent.keyDown(window, { key: 'r' })
    expect(place('furniture-preview')).toEqual([200, 83, 90])
    fireEvent.click(screen.getByRole('button', { name: 'Turn' }))
    fireEvent.click(screen.getByRole('button', { name: 'Turn' }))
    expect(place('furniture-preview')).toEqual([200, 83, 270])
    go('onClick', 200, 110)
    go('onMouseMove', 200, 160)
    expect(place('furniture-preview')).toEqual([200, 160, 270])
    expect(onAddFurniture.mock.calls[0][0].turn_degrees).toBe(270)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onToolChange).toHaveBeenCalledWith('select')
  })

  it('touches the furniture that stands at the same wall', () => {
    const { onAddFurniture } = adding({ newFurniture: { kind: 'night_table' }, draft: { walls, rooms, symbols: [], wirings: [], openings: [], furniture: [bed] } })
    go('onClick', 260, 60)
    expect(onAddFurniture).toHaveBeenCalledWith({ kind: 'night_table', center: { x: 248.75, y: 56 }, turn_degrees: 0 })
  })

  it('works with the arrow keys and Enter', () => {
    const { onAddFurniture } = adding(), paper = document.querySelector('[data-plan]')
    paper.focus()
    for (let press = 0; press < 5; press++) fireEvent.keyDown(paper, { key: 'ArrowUp' })
    fireEvent.keyDown(paper, { key: 'Enter' })
    expect(onAddFurniture).toHaveBeenCalledExactlyOnceWith({ kind: 'bed_double', center: { x: 200, y: 96.75 }, turn_degrees: 0 })
  })

  it('puts nothing beside the sheet', () => {
    const { onAddFurniture } = adding()
    go('onMouseMove', -5, 20)
    go('onClick', -5, 20)
    expect(named('furniture-preview')).toBeNull()
    expect(onAddFurniture).not.toHaveBeenCalled()
  })

  it('asks for the scale first, and leads there', () => {
    const onOpenScale = vi.fn(), { onAddFurniture, again } = adding({ furnitureTask: { label: 'Check the scale', action: 'scale' }, onOpenScale })
    go('onMouseMove', 200, 110)
    go('onClick', 200, 110)
    expect([named('furniture-preview'), onAddFurniture.mock.calls]).toEqual([null, []])
    expect(screen.getByText('Furniture has its real size, so the plan needs its scale first.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Check the scale' }))
    expect(onOpenScale).toHaveBeenCalledWith('scale')
    again({ furnitureTask: null, newFurniture: null })
    expect(screen.getByText('Choose a piece first.')).toBeTruthy()
  })
})
