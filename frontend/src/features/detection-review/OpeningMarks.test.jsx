/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('react-konva', () => {
  const node = tag => function Mock({ children, text, ...props }) { return <div data-konva={tag} data-name={props.name} ref={element => { if (element) element.konvaProps = props }}>{text}{children}</div> }
  return Object.fromEntries(['Stage', 'Layer', 'Group', 'Image', 'Line', 'Rect', 'Circle', 'Text', 'Arrow'].map(tag => [tag, node(tag)]))
})
import { DemoInterpretationCanvas } from './DemoInterpretationCanvas.jsx'
afterEach(cleanup)

const door = { id: 'manual-opening-0001', disposition: 'added', kind: 'door', points: [{ x: 60, y: 50 }, { x: 80, y: 50 }] }
const draft = { walls: [{ id: 'wall-0001', disposition: 'accepted', start: { x: 50, y: 50 }, end: { x: 250, y: 50 } }], rooms: [], symbols: [], wirings: [], openings: [door, { ...door, id: 'manual-opening-0002', disposition: 'rejected' }] }
const LAYERS = { source: false, walls: true, rooms: false, symbols: false }
const plan = props => render(<DemoInterpretationCanvas width={400} height={300} draft={draft} layers={LAYERS} scaleMeters={20} newOpening={{ kind: 'window', width: 1 }} {...props}/>).container
const named = (view, name) => view.querySelector(`[data-name="${name}"]`)
/** The mouse of a test: the plan starts at 0,0 and is not zoomed. */
const at = (x, y) => ({ evt: {}, target: { attrs: {}, position() {}, getStage: () => ({ getPointerPosition: () => ({ x, y }), getRelativePointerPosition: () => ({ x, y }), getAbsoluteTransform: () => ({ copy: () => ({ invert: () => ({ point: p => p }) }) }) }) } })

it('shows the width on the wall and adds a window there', () => {
  const add = vi.fn(), view = plan({ tool: 'opening', onAddOpening: add }), stage = view.querySelector('[data-konva="Stage"]')
  act(() => stage.konvaProps.onMouseMove(at(150, 52)))
  expect(named(view, 'opening-preview').textContent).toMatch('1')
  act(() => stage.konvaProps.onClick(at(150, 52)))
  expect(add).toHaveBeenCalledWith({ kind: 'window', points: [{ x: 140, y: 50 }, { x: 160, y: 50 }] })
  act(() => stage.konvaProps.onClick(at(150, 290)))
  expect(add).toHaveBeenCalledTimes(1)
})
it('asks for the scale first, because the size of a door means nothing without it', () => {
  const add = vi.fn(), view = plan({ tool: 'opening', onAddOpening: add, scaleMeters: null })
  expect(screen.getByText(/Set the scale of the plan first/)).toBeTruthy()
  act(() => view.querySelector('[data-konva="Stage"]').konvaProps.onClick(at(150, 50)))
  expect(add).not.toHaveBeenCalled()
})
it('shows what is on the plan and follows its layer', () => {
  const view = plan({ tool: 'select' })
  expect(named(view, `opening-${door.id}`)).not.toBeNull()
  expect(named(view, 'opening-manual-opening-0002')).toBeNull()
  cleanup()
  expect(named(plan({ layers: { ...LAYERS, openings: false } }), `opening-${door.id}`)).toBeNull()
})
it('slides along the wall, gets wider from an end, and goes with Delete', () => {
  const update = vi.fn(), remove = vi.fn(), pick = vi.fn(), view = plan({ tool: 'select', selected: { kind: 'opening', id: door.id }, onSelect: pick, onUpdateOpening: update, onDeleteOpening: remove })
  const drag = (name, x, y) => { act(() => named(view, name).konvaProps.onDragMove(at(x, y))); expect(update).not.toHaveBeenCalled(); act(() => named(view, name).konvaProps.onDragEnd(at(x, y))); const next = update.mock.lastCall[0]; update.mockClear(); return next.points.map(point => point.x) }
  expect(drag(`opening-${door.id}`, 200, 45)).toEqual([190, 210])
  expect(drag('opening-end-1', 120, 90)).toEqual([60, 120])
  fireEvent.keyDown(window, { key: 'Delete' })
  expect(remove).toHaveBeenCalledWith(door.id)
})
it('only looks for someone who may not change the plan', () => {
  const view = plan({ tool: 'select', selected: { kind: 'opening', id: door.id } })
  expect(named(view, `opening-${door.id}`).konvaProps.draggable).toBe(false)
  expect(named(view, 'opening-end-0')).toBeNull()
})
