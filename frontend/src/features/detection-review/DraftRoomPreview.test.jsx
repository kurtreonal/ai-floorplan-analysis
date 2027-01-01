/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx'
import { DraftRoomPreview } from './DraftRoomPreview.jsx'

const capture = vi.hoisted(() => ({ props: null, savePicture: null, view: null }))
vi.mock('../viewer-3d/savePicture.js', async original => ({ ...await original(), savePicture: (...args) => capture.savePicture(...args) }))
vi.mock('../viewer-3d/StudioCanvas.jsx', async () => {
  const { useImperativeHandle, useEffect } = await import('react')
  return { StudioCanvas: props => {
    capture.props = props
    const { controlsRef, onControlsReady } = props
    useImperativeHandle(controlsRef, () => capture.view, [])
    useEffect(() => { onControlsReady(true) }, [onControlsReady])
    return <section data-viewer-3d tabIndex={0} aria-label={props.label}>Scene</section>
  } }
})
beforeEach(() => {
  capture.view = Object.fromEntries(['overview', 'look', 'near', 'turn', 'zoom', 'top'].map(name => [name, vi.fn()]))
  capture.savePicture = vi.fn()
})
afterEach(cleanup)

const LAYERS = { rooms: true, walls: true, symbols: true, wirings: true }, SOLID = { roof: false, clearWalls: false, fullWalls: false, night: false, lights: { all: false, except: [] } }, NAMES = {}
const plan = parts => ({ rooms: [], walls: [], symbols: [], wirings: [], ...parts })
const View = props => <DraftRoomPreview active layers={LAYERS} solid={SOLID} presentations={NAMES} width={400} height={200} projectId={1} onSelect={() => {}} {...props}/>
const square = { id: 'room-1', name: 'Kitchen', boundary: [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }, { x: 10, y: 90 }] }

describe('what the 3D view shows', () => {
  it('uses the scale of the drawing for the length of a wire, and asks for the scale without one', () => {
    const draft = plan({ wirings: [{ id: 'w', points: [{ x: 10, y: 20 }, { x: 110, y: 20 }], disposition: 'unresolved' }] }), open = vi.fn()
    const { rerender } = render(<View draft={draft} width={841} height={594} routingContext={{ pixels_per_meter: 10, scale_basis: 'ved_paper_ratio_draft', scale_approved: false }}/>)
    const { scene } = capture.props, [start, end] = scene.draftWires[0].points
    expect(Math.hypot(...start.map((value, index) => end[index] - value)) / scene.unitsPerMeter).toBeCloseTo(10)
    rerender(<View draft={draft} routingContext={{ pixels_per_meter: null }} onOpenScale={open}/>)
    fireEvent.click(screen.getByRole('button', { name: 'Set the scale' }))
    expect(open).toHaveBeenCalledOnce()
  })
  it('shows sample furniture with a note, and puts it away while something is placed, moved or drawn', async () => {
    const large = { ...square, name: 'Bedroom' }, draft = plan({ rooms: [large], symbols: [{ id: 's', center: { x: 50, y: 50 } }] }), context = { pixels_per_meter: 20 }, words = 'The furniture is a sample and is not part of the plan.'
    const controls = { current: null }, solid = { ...SOLID, furniture: true }, onSolid = vi.fn(), all = { draft, controls, solid, onSolid, routingContext: context, placement: { family: 'outlet', name: 'Outlet' }, onPlaceDevice: () => {}, selected: { kind: 'symbol', id: 's' }, onUpdateSymbol: () => {} }
    const { rerender } = render(<View {...all}/>), shown = () => [capture.props.furniture.length > 0, Boolean(screen.queryByText(words))]
    expect(shown()).toEqual([true, true])
    await act(() => controls.current.picture())
    expect(capture.savePicture.mock.calls[0][1]).toContain(words)
    for (const navigationMode of ['place-device', 'move', 'draw', 'wire']) { rerender(<View {...all} navigationMode={navigationMode}/>); expect(shown(), navigationMode).toEqual([false, false]) }
    rerender(<View {...all}/>); expect(shown()).toEqual([true, true])
    rerender(<View {...all} layers={{ ...LAYERS, rooms: false, openings: false }}/>); expect(shown()).toEqual([true, true]) // Hidden names do not empty the rooms.
    act(() => capture.props.onSlow()); expect(onSolid).toHaveBeenCalledWith({ ...solid, furniture: false })
    rerender(<View {...all} solid={SOLID}/>); expect(shown()).toEqual([false, false])
    rerender(<View {...all} routingContext={{ pixels_per_meter: 20, estimated: true }}/>); expect(shown()).toEqual([false, false]) // Nobody confirmed the scale.
  })
  it('selects a wall without building the plan again', () => {
    const draft = plan({ walls: [{ id: 'wall-1', start: { x: 10, y: 20 }, end: { x: 100, y: 20 } }] })
    const { rerender } = render(<View draft={draft} selected={{ kind: 'wall', id: 'wall-1' }}/>)
    const { scene } = capture.props
    expect(capture.props.selectedWallId).toBe('wall-1')
    rerender(<View draft={draft} selected={{ kind: 'symbol', id: 'device' }}/>)
    expect(capture.props.selectedWallId).toBeNull()
    expect(capture.props.scene).toBe(scene)
  })
  it('hides a layer that is switched off and keeps the plan itself as it is', () => {
    const draft = plan({ rooms: [square], walls: [{ id: 'w', start: { x: 10, y: 10 }, end: { x: 90, y: 10 } }], symbols: [{ id: 's', center: { x: 50, y: 50 } }], wirings: [{ id: 'wire', points: [{ x: 40, y: 50 }, { x: 90, y: 90 }] }] })
    const before = structuredClone(draft), shown = () => ['walls', 'symbols', 'draftWires'].map(list => capture.props.scene[list].length)
    const { rerender } = render(<View draft={draft}/>)
    expect(shown()).toEqual([1, 1, 1])
    expect(capture.props.scene.rooms[0].name).toBe('Kitchen')
    rerender(<View draft={draft} layers={{ rooms: false, walls: false, symbols: false, wirings: false }}/>)
    expect(shown()).toEqual([0, 0, 0])
    expect(capture.props.scene.rooms[0].name).toBeNull() // The floor stays, only its name goes.
    expect(draft).toEqual(before)
  })
  it('shows low walls first, and full, clear or roofed ones when asked', () => {
    const draft = plan({ walls: [{ id: 'w', start: { x: 10, y: 10 }, end: { x: 90, y: 10 } }] })
    const { rerender } = render(<View draft={draft} routingContext={{ pixels_per_meter: 10 }}/>)
    expect(capture.props).toMatchObject({ wallMode: 'full', wallTop: 1.4 * capture.props.scene.unitsPerMeter, visibility: { roof: false } })
    rerender(<View draft={draft} solid={{ roof: true, clearWalls: true, fullWalls: true, night: true, lights: { all: true, except: [] } }}/>)
    expect(capture.props).toMatchObject({ wallMode: 'xray', wallTop: null, night: true, lights: { all: true, except: [] }, visibility: { roof: true } })
  })
  it('switches a lamp without a change to the plan, and zooms to the selected lamp or the last one that was switched', () => {
    const at = x => ({ center: { x, y: 50 }, disposition: 'confirmed' }), draft = plan({ rooms: [square], symbols: [{ id: 'a', ...at(20) }, { id: 'b', ...at(60) }, { id: 'c', ...at(80) }] }), before = structuredClone(draft)
    const names = { a: { family: 'round-light' }, b: { family: 'round-light' }, c: { family: 'outlet' } }, onSolid = vi.fn(), update = vi.fn(), props = { draft, presentations: names, onSolid, onUpdateSymbol: update }
    const { rerender } = render(<View {...props}/>), zoom = () => screen.queryByRole('button', { name: 'Zoom to the light' })
    capture.view.visit = vi.fn()
    expect(zoom()).toBeNull()
    act(() => capture.props.onSwitchLight('a'))
    expect(onSolid).toHaveBeenCalledExactlyOnceWith({ ...SOLID, lights: { all: false, except: ['a'] } })
    fireEvent.click(zoom())
    const [[eyeA]] = capture.view.visit.mock.calls
    rerender(<View {...props} selected={{ kind: 'symbol', id: 'b' }}/>)
    fireEvent.click(zoom())
    expect(capture.view.visit.mock.calls[1][0][0]).toBeGreaterThan(eyeA[0])
    expect(screen.queryByRole('button', { name: /^Light o/ })).toBeNull()
    expect(update).not.toHaveBeenCalled(); expect(draft).toEqual(before)
  })
  it('says what cannot be shown and what to do about it', () => {
    const { rerender } = render(<View draft={plan({ symbols: [{ id: 'bad', center: { x: NaN, y: 20 } }] })}/>)
    expect(screen.getByText('1 device cannot be shown in 3D. Correct it in 2D first.')).toBeTruthy()
    rerender(<View draft={plan({ symbols: [{ id: 'a', center: { x: NaN, y: 20 } }, { id: 'b', center: { x: 5, y: NaN } }], wirings: [{ id: 'w', points: [{ x: NaN, y: 1 }, { x: 2, y: 2 }] }] })}/>)
    expect(screen.getByText('2 devices and 1 wire cannot be shown in 3D. Correct them in 2D first.')).toBeTruthy()
    rerender(<View draft={plan()}/>)
    expect(screen.getByText(/There is nothing on this plan yet/)).toBeTruthy()
  })
})

describe('changing the plan in 3D', () => {
  it('moves a dragged device in drawing units, keeps the ceiling height rule, and selects the device', () => {
    const draft = plan({ walls: [{ id: 'w', start: { x: 10, y: 10 }, end: { x: 90, y: 10 } }], symbols: [{ id: 's', center: { x: 50, y: 50 } }] })
    const before = structuredClone(draft), update = vi.fn(), select = vi.fn(), props = { draft, width: 100, height: 200, onUpdateSymbol: update, onSelect: select }
    const { rerender } = render(<View {...props}/>)
    expect(capture.props.scene.ceilingElevation).toBe(.75) // 3 m, with the long side counting as 40 m.
    rerender(<View {...props} routingContext={{ ceiling_height_meters: 4 }}/>)
    expect(capture.props.scene.ceilingElevation).toBe(1)
    act(() => capture.props.onMoveSymbol('s', { x: 3, y: 4 }))
    expect(update).toHaveBeenLastCalledWith({ ...draft.symbols[0], center: { x: 60, y: 80 } })
    expect(select).toHaveBeenLastCalledWith({ kind: 'symbol', id: 's' })
    act(() => capture.props.onMoveSymbol('s', { x: 3, y: 4, mountingWallId: 'w', mountingHeight: 1.2 }))
    expect(update).toHaveBeenLastCalledWith({ ...draft.symbols[0], center: { x: 60, y: 80 }, mounting_wall_id: 'w', mounting_height_meters: 1.2, mounting_reference: 'device_center', mounting_height_source: 'designer' })
    expect(draft).toEqual(before)
  })
  it('selects a wire and moves its end, also on a plan with wires only', () => {
    const draft = plan({ wirings: [{ id: 'wire', points: [{ x: 40, y: 50 }, { x: 250, y: 150 }], disposition: 'unresolved', elevation_meters: null }] }), select = vi.fn(), move = vi.fn(), click = { button: 0 }
    render(<View draft={draft} onSelect={select} onMoveWirePoint={move} selected={{ kind: 'wiring', id: 'wire' }}/>)
    expect(capture.props.scene.draftWires[0].points).toEqual([[1, .75, 1.25], [6.25, .75, 3.75]])
    expect(capture.props.selectedWireId).toBe('wire')
    capture.props.onSelectWire('wire', click)
    expect(select).toHaveBeenCalledWith({ kind: 'wiring', id: 'wire' }, click)
    capture.props.onMoveWirePoint('wire', 1, { x: 5, y: 3 })
    expect(move).toHaveBeenCalledWith('wire', 1, { x: 200, y: 120 })
  })
  it('joins a wire end to the exact place of a device', () => {
    const draft = plan({ symbols: [{ id: 's', center: { x: 80.25, y: 60.5 } }], wirings: [{ id: 'wire', points: [{ x: 40, y: 50 }, { x: 250, y: 150 }] }] }), move = vi.fn()
    render(<View draft={draft} onMoveWirePoint={move}/>)
    const snap = capture.props.onFindWireDeviceSnap('wire', 1, { x: 79, y: 59 }, () => 8, 16)
    expect(snap.point).toEqual(draft.symbols[0].center)
    capture.props.onMoveWirePoint('wire', 1, { x: 2, y: 1.5 }, snap)
    expect(move).toHaveBeenCalledWith('wire', 1, draft.symbols[0].center, snap)
  })
  it('draws a wire, stays in the same view afterwards, and explains when drawing needs the scale', () => {
    const add = vi.fn(), props = { draft: plan(), navigationMode: 'wire', onAddWire: add, onOpenScale: vi.fn() }, { rerender } = render(<View {...props} routingContext={{ pixels_per_meter: 10 }}/>)
    expect(screen.getByText('Click where the wire starts.')).toBeTruthy()
    for (const point of [{ x: 20, y: 30 }, { x: 80, y: 30 }]) act(() => capture.props.drawing.pointer(point, {}, true))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(add).toHaveBeenCalledOnce()
    rerender(<View {...props} draft={plan()} navigationMode="select" editingSession={2} routingContext={{ pixels_per_meter: 10 }}/>)
    expect(screen.getByRole('region', { name: 'The plan in 3D' })).toBeTruthy()
    rerender(<View {...props}/>)
    expect(screen.getByText(/Set the scale of the drawing first/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Set the scale' })[0])
    expect(props.onOpenScale).toHaveBeenCalledOnce()
  })
  it('places the chosen device, or moves the selected one, where the floor is clicked', () => {
    const place = vi.fn(), tool = vi.fn(), update = vi.fn(), draft = plan({ symbols: [{ id: 's', center: { x: 50, y: 50 } }] }), names = { s: { family: 'outlet' } }
    const { rerender } = render(<View draft={draft} navigationMode="place-device" placement={{ family: 'outlet', name: 'Outlet' }} onPlaceDevice={place} onToolChange={tool}/>)
    expect(screen.getByText('Click the floor to place: Outlet.')).toBeTruthy()
    capture.props.placing.onPlace({ x: 20, y: 30 })
    expect(place).toHaveBeenCalledExactlyOnceWith({ x: 20, y: 30 })
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(tool).toHaveBeenLastCalledWith('select')
    rerender(<View draft={draft} presentations={names} navigationMode="move" selected={{ kind: 'symbol', id: 's' }} onUpdateSymbol={update} onToolChange={tool}/>)
    expect(screen.getByText(/^Drag the device, or click its new place/)).toBeTruthy()
    act(() => capture.props.placing.onPlace({ x: 70, y: 80 }))
    expect(update).toHaveBeenCalledExactlyOnceWith({ ...draft.symbols[0], center: { x: 70, y: 80 } })
    expect(tool).toHaveBeenCalledTimes(2)
  })
  it.each([
    ['placing a device', { navigationMode: 'place-device', placement: { family: 'outlet', name: 'Outlet' }, onPlaceDevice: () => {} }],
    ['choosing a device', { navigationMode: 'place-device' }],
    ['moving a device', { navigationMode: 'move', selected: { kind: 'symbol', id: 's' }, onUpdateSymbol: () => {} }],
    ['drawing a wall', { navigationMode: 'draw' }],
    ['drawing a wire', { navigationMode: 'wire' }],
  ])('stops %s with one Escape', (what, more) => {
    const tool = vi.fn(), all = { draft: plan({ symbols: [{ id: 's', center: { x: 50, y: 50 } }] }), presentations: { s: { family: 'outlet' } }, routingContext: { pixels_per_meter: 20 }, onToolChange: tool, ...more }, { rerender } = render(<View {...all}/>)
    fireEvent.keyDown(window, { key: 'a' })
    for (const name of ['input', 'textarea', 'select']) { const field = document.body.appendChild(document.createElement(name)); fireEvent.keyDown(field, { key: 'Escape' }); field.remove() }
    expect(tool).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' }); expect(tool).toHaveBeenCalledExactlyOnceWith('select')
    tool.mockClear(); rerender(<View {...all} navigationMode="select"/>); fireEvent.keyDown(window, { key: 'Escape' }); expect(tool).not.toHaveBeenCalled()
  })
  it('keeps the device in the hand when Escape only closes a dialog on top', () => {
    const tool = vi.fn(), close = vi.fn(), all = { draft: plan({ symbols: [] }), navigationMode: 'place-device', placement: { family: 'outlet', name: 'Outlet' }, onPlaceDevice: () => {}, onToolChange: tool }
    const page = open => <><View {...all}/><Dialog open={open} onOpenChange={close}><DialogContent><DialogTitle>Find another device</DialogTitle><DialogDescription>Search by name or code</DialogDescription></DialogContent></Dialog></>
    const { rerender } = render(page(true))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }); expect(close).toHaveBeenCalledExactlyOnceWith(false); expect(tool).not.toHaveBeenCalled()
    rerender(page(false)); fireEvent.keyDown(document.body, { key: 'Escape' }); expect(tool).toHaveBeenCalledExactlyOnceWith('select')
  })
  it('changes nothing for someone who may only look', () => {
    render(<View draft={plan({ symbols: [{ id: 's', center: { x: 50, y: 50 } }], furniture: [{ id: 'furniture-0001', kind: 'sofa', center: { x: 50, y: 50 }, turn_degrees: 0 }] })} routingContext={{ pixels_per_meter: 20 }} selected={{ kind: 'furniture', id: 'furniture-0001' }}/>)
    expect(capture.props.selectedFurnitureId).toBe('furniture-0001'); expect(capture.props.furnitureTools).toBeUndefined()
    expect(capture.props.onMoveSymbol).toBeUndefined()
    expect(capture.props.onMoveWirePoint).toBeUndefined()
    expect(capture.props.placing).toBeNull()
  })
})

describe('moving around in 3D', () => {
  it('glides down from the flat plan, goes to what is asked for, and looks into a room', () => {
    const draft = plan({ rooms: [square], symbols: [{ id: 's', center: { x: 50, y: 50 } }] }), leave = vi.fn()
    const { rerender } = render(<View draft={draft}/>)
    expect(capture.view.overview).toHaveBeenCalledOnce()
    rerender(<View draft={draft} focusRequest={{ kind: 'symbol', id: 's' }}/>)
    expect(capture.view.near).toHaveBeenCalledOnce()
    rerender(<View draft={draft} inside={{ id: 'room-1' }} onLeaveRoom={leave} layers={{ ...LAYERS, rooms: false }}/>)
    expect(capture.view.look).toHaveBeenCalledOnce()
    expect(screen.getByText('You are looking into Kitchen.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'See the whole plan' }))
    expect(leave).toHaveBeenCalledOnce()
    expect(capture.view.overview).toHaveBeenCalledTimes(2)
  })
  it('turns, tilts and zooms with buttons and with the keyboard', () => {
    render(<View draft={plan({ rooms: [square] })}/>)
    for (const name of ['Turn left', 'Turn right', 'Zoom in', 'Zoom out']) fireEvent.click(screen.getByRole('button', { name }))
    expect(capture.view.turn.mock.calls).toEqual([[-Math.PI / 4], [Math.PI / 4]])
    expect(capture.view.zoom.mock.calls).toEqual([[1.3], [1 / 1.3]])
    fireEvent.click(screen.getByRole('button', { name: 'Top view' }))
    expect(capture.view.top).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Top view' }).getAttribute('aria-pressed')).toBe('true')
    const scene = screen.getByRole('region', { name: 'The plan in 3D' })
    for (const key of ['ArrowLeft', 'ArrowUp', '+']) fireEvent.keyDown(scene, { key })
    fireEvent.keyDown(scene, { key: 'ArrowLeft', ctrlKey: true })
    expect(capture.view.turn).toHaveBeenCalledTimes(4)
    expect(capture.view.turn).toHaveBeenLastCalledWith(0, Math.PI / 12)
    expect(capture.view.zoom).toHaveBeenCalledTimes(3)
  })
  it('goes back up to the flat plan, and never waits long for it', async () => {
    vi.useFakeTimers()
    const controls = { current: null }, done = vi.fn()
    render(<View draft={plan({ rooms: [square] })} controls={controls}/>)
    capture.view.top.mockReturnValue(new Promise(() => {}))
    controls.current.leave().then(done)
    await vi.advanceTimersByTimeAsync(600)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(done).toHaveBeenCalledOnce()
    vi.useRealTimers()
  })
  it('saves a picture that says it is no approved plan, and tells when that fails', async () => {
    const controls = { current: null }, draft = plan({ rooms: [square] })
    const { rerender } = render(<View draft={draft} controls={controls}/>)
    await act(() => controls.current.picture())
    expect(capture.savePicture.mock.calls[0][1]).toBe('Planning picture with estimated sizes. The floors are only for show. Not an approved electrical plan.')
    rerender(<View draft={draft} controls={controls} routingContext={{ pixels_per_meter: 10, height_basis: 'approved' }}/>)
    await act(() => controls.current.picture())
    expect(capture.savePicture.mock.calls[1][1]).toBe('Planning picture. The floors are only for show. Not an approved electrical plan.')
    capture.savePicture.mockRejectedValue(new Error('no canvas'))
    await act(() => controls.current.picture())
    expect(screen.getByText('The picture could not be saved. Try again.')).toBeTruthy()
  })
})

describe('furniture in 3D', () => {
  const sofa = { id: 'furniture-0001', kind: 'sofa', center: { x: 50, y: 40 }, turn_degrees: 0, source: 'manual' }, context = { pixels_per_meter: 20 }, draft = plan({ rooms: [{ ...square, name: 'Living room' }], walls: [{ id: 'w', start: { x: 10, y: 10 }, end: { x: 90, y: 10 } }], furniture: [sofa] })
  const handlers = () => ({ onAddFurniture: vi.fn(), onUpdateFurniture: vi.fn(), onTurnFurniture: vi.fn(), onDeleteFurniture: vi.fn(), onToolChange: vi.fn() })
  it('shows the plan’s own furniture, which can be hidden, and what is needed to change it', () => {
    const on = handlers(), select = vi.fn(), all = { draft, routingContext: context, solid: { ...SOLID, furniture: true }, onSelect: select, selected: { kind: 'furniture', id: sofa.id }, ...on }, { rerender } = render(<View {...all}/>)
    expect(capture.props.scene.placedFurniture).toBe(draft.furniture)
    expect(capture.props.furniture).toEqual([]) // The room has its own, so it gets no sample.
    expect(screen.queryByText(/is a sample/)).toBeNull()
    expect(capture.props.furnitureTools).toMatchObject({ walls: draft.walls, snapping: true, furniture: draft.furniture, width: 400, height: 200, onUpdate: on.onUpdateFurniture, onTurn: on.onTurnFurniture, onDelete: on.onDeleteFurniture })
    expect([capture.props.selectedFurnitureId, capture.props.placing]).toEqual([sofa.id, null])
    capture.props.onSelectFurniture(sofa.id, { button: 0 })
    expect(select).toHaveBeenCalledWith({ kind: 'furniture', id: sofa.id }, { button: 0 })
    rerender(<View {...all} layers={{ ...LAYERS, furniture: false }}/>)
    expect(capture.props.scene.placedFurniture).toEqual([]); expect(capture.props.furniture).toEqual([]) // Hidden, but still not replaced by samples.
  })
  it('says which furniture is a sample when a plan has both kinds, on the screen and on the picture', async () => {
    const both = plan({ rooms: [{ ...square, name: 'Living room' }, { id: 'room-2', name: 'Bedroom', boundary: [{ x: 100, y: 10 }, { x: 190, y: 10 }, { x: 190, y: 90 }, { x: 100, y: 90 }] }], furniture: [sofa] }), controls = { current: null }, words = 'Some of the furniture is a sample and is not part of the plan.'
    const { rerender } = render(<View draft={both} controls={controls} routingContext={context} solid={{ ...SOLID, furniture: true }}/>)
    expect(screen.getByText(words)).toBeTruthy()
    await act(() => controls.current.picture())
    expect(capture.savePicture.mock.calls[0][1]).toContain(`The floors and the furniture are only for show. ${words}`)
    rerender(<View draft={both} controls={controls} routingContext={context}/>)
    await act(() => controls.current.picture())
    expect(capture.savePicture.mock.calls[1][1]).toBe('Planning picture. The floors and the furniture are only for show. Not an approved electrical plan.')
  })
  it('puts a new piece where the floor is clicked, stays ready for another one, and stops', () => {
    const on = handlers(), all = { draft, routingContext: context, navigationMode: 'furniture', ...on }, { rerender } = render(<View {...all}/>)
    expect(screen.getByText('Choose a piece first.')).toBeTruthy(); expect(capture.props.placing).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' }); expect(on.onToolChange).toHaveBeenLastCalledWith('select'); on.onToolChange.mockClear()
    rerender(<View {...all} newFurniture={{ kind: 'bed_double_deck' }}/>)
    expect(screen.getByText('Click the floor to place: Double deck bed.')).toBeTruthy(); expect(capture.props.placing.piece).toEqual({ kind: 'bed_double_deck' })
    act(() => capture.props.placing.onPlace({ center: { x: 60, y: 70 }, turn_degrees: 90 }))
    expect(on.onAddFurniture).toHaveBeenCalledExactlyOnceWith({ kind: 'bed_double_deck', center: { x: 60, y: 70 }, turn_degrees: 90 }); expect(on.onToolChange).not.toHaveBeenCalled()
    capture.props.placing.grip.current = vi.fn(); fireEvent.click(screen.getByRole('button', { name: 'Turn' }))
    expect(capture.props.placing.grip.current).toHaveBeenCalledExactlyOnceWith(90)
    const scene = screen.getByRole('region', { name: 'The plan in 3D' })
    fireEvent.keyDown(scene, { key: 'ArrowLeft' }); expect(capture.view.turn).not.toHaveBeenCalled() // The arrows move the piece.
    fireEvent.keyDown(scene, { key: '+' }); expect(capture.view.zoom).toHaveBeenCalledOnce()
    fireEvent.keyDown(document.body.appendChild(document.createElement('input')), { key: 'Escape' }); expect(on.onToolChange).not.toHaveBeenCalled()
    fireEvent.keyDown(scene, { key: 'Escape' }); expect(on.onToolChange).toHaveBeenLastCalledWith('select')
  })
  it('moves the chosen piece with a click, and asks for the scale before anything else', () => {
    const on = handlers(), scale = vi.fn(), all = { draft, routingContext: context, navigationMode: 'move', selected: { kind: 'furniture', id: sofa.id }, ...on }, { rerender } = render(<View {...all}/>)
    expect(screen.getByText('Click the new place for it.')).toBeTruthy(); expect(capture.props.placing.piece).toBe(sofa)
    act(() => capture.props.placing.onPlace({ center: { x: 60, y: 70 }, turn_degrees: 0 }))
    expect(on.onUpdateFurniture).toHaveBeenCalledExactlyOnceWith({ ...sofa, center: { x: 60, y: 70 } }); expect(on.onToolChange).toHaveBeenLastCalledWith('select')
    rerender(<View {...all} navigationMode="furniture" newFurniture={{ kind: 'sofa' }} furnitureTask={{ label: 'Check the scale', action: 'scale' }} onOpenScale={scale}/>)
    expect(screen.getByText('Furniture has its real size, so the plan needs its scale first.')).toBeTruthy(); expect(capture.props.placing).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Check the scale' }))
    expect(scale).toHaveBeenCalledExactlyOnceWith('scale')
  })
  it('goes to a piece that is asked for, and shows a plan that has nothing but furniture', () => {
    const only = plan({ furniture: [sofa] }), { rerender } = render(<View draft={only} routingContext={context}/>)
    expect(screen.queryByText(/There is nothing on this plan yet/)).toBeNull()
    rerender(<View draft={only} routingContext={context} focusRequest={{ kind: 'furniture', id: sofa.id }}/>)
    expect(capture.view.near).toHaveBeenCalledOnce()
  })
})
