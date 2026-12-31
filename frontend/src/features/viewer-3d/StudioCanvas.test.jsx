/* @vitest-environment jsdom */

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Canvas } from '@react-three/fiber'
import { CanonicalScene } from './CanonicalScene.jsx'
import { DraftWiring3D } from './DraftWiring3D.jsx'
import { DrawingPlane3D } from './DrawingPlane3D.jsx'
import { CarriedFurniture3D, PlacedFurniture3D } from './PlacedFurniture3D.jsx'
import { PlacePlane3D } from './PlacePlane3D.jsx'
import { LampMark } from './LampButtons.jsx'
import { LAMPS_OFF, switchLamp } from './lamps.js'
import { StudioCanvas } from './StudioCanvas.jsx'
import { Lamps3D, StudioLight } from './StudioLight.jsx'
import { StudioQuality } from './StudioQuality.jsx'
import { ViewerCameraControls } from './ViewerCameraControls.jsx'

vi.mock('@react-three/fiber', () => ({
  events: () => ({}),
  Canvas: vi.fn(({ fallback, frameloop }) => <div data-testid="r3f-canvas" data-frameloop={frameloop}>{fallback}</div>),
}))
vi.mock('./ViewerCameraControls.jsx', () => ({ ViewerCameraControls: () => null }))

afterEach(() => { cleanup(); vi.clearAllMocks() })
const scene = { previewOnly: true, sourceScale: .1, target: [0, 0, 0], extent: 10, elevation: 0, walls: [], symbols: [], draftWires: [] }
const canvas = () => Canvas.mock.calls.at(-1)[0]
const part = type => canvas().children.find(child => child?.type === type)?.props
const press = (from, to = from) => {
  const viewport = screen.getByRole('region', { name: '3D viewer' })
  fireEvent.pointerDown(viewport, { button: 0, clientX: from, clientY: 10 })
  fireEvent.pointerUp(viewport, { button: 0, clientX: to, clientY: 10 })
}

describe('the 3D view', () => {
  it('draws only when something changes, and says what it shows where 3D is not possible', () => {
    render(<StudioCanvas controlsRef={{ current: null }} onControlsReady={vi.fn()}/>)
    expect(screen.getByTestId('r3f-canvas').dataset.frameloop).toBe('demand')
    expect(screen.getByRole('status').textContent).toMatch(/plan in 3D, with its walls, devices and wires/)
    expect(canvas().camera).toEqual({ position: [10, 8.5, 10], fov: 42, near: .01, far: 300 })
  })
  it('puts the furniture away while something is dragged, placed or drawn', () => {
    const furniture = [{ kind: 'sofa', center: { x: 1, y: 1 }, turn_degrees: 0 }], slow = vi.fn(), shown = () => [part(CanonicalScene).furniture.length, Boolean(part(StudioQuality).onSlow)]
    const { rerender } = render(<StudioCanvas scene={scene} furniture={furniture} onSlow={slow}/>)
    expect(shown()).toEqual([1, true])
    act(() => part(CanonicalScene).onDraggingChange(true)); expect(shown()).toEqual([0, false])
    act(() => part(CanonicalScene).onDraggingChange(false)); expect(shown()).toEqual([1, true])
    rerender(<StudioCanvas scene={scene} furniture={furniture} onSlow={slow} placing={{ family: 'outlet', onPlace: vi.fn() }}/>); expect(shown()).toEqual([0, false])
    rerender(<StudioCanvas scene={scene} furniture={furniture} onSlow={slow} drawing={{ enabled: true, vertices: [] }}/>); expect(shown()).toEqual([0, false])
  })
  it('shows the furniture of the plan, and keeps the samples while a piece of it is dragged', () => {
    const own = { ...scene, placedFurniture: [{ id: 'f1', kind: 'sofa', center: { x: 10, y: 10 }, turn_degrees: 0 }] }, samples = [{ kind: 'sofa', center: { x: 1, y: 1 }, turn_degrees: 0 }], tools = { furniture: own.placedFurniture }, select = vi.fn()
    const props = { scene: own, furniture: samples, furnitureTools: tools, onSelectFurniture: select, selectedFurnitureId: 'f1' }, view = render(<StudioCanvas {...props}/>)
    expect(part(PlacedFurniture3D)).toMatchObject({ scene: own, chosenId: 'f1', tools })
    press(10); part(PlacedFurniture3D).onSelect('f1', { delta: 0, button: 0 })
    expect(select).toHaveBeenCalledOnce()
    act(() => part(PlacedFurniture3D).onDraggingChange(true, 'f1'))
    expect([part(CanonicalScene).furniture.length, part(CanonicalScene).liftedId, part(ViewerCameraControls).enabled]).toEqual([1, 'f1', false])
    act(() => part(PlacedFurniture3D).onDraggingChange(false))
    expect([part(CanonicalScene).liftedId, part(ViewerCameraControls).enabled]).toEqual([null, true])
    view.rerender(<StudioCanvas {...props} navigationMode="wire" drawing={{ enabled: true, vertices: [] }}/>)
    expect(part(PlacedFurniture3D)).toMatchObject({ tools: null, onSelect: undefined }) // A click belongs to the wire now.
    view.rerender(<StudioCanvas scene={scene}/>)
    expect(part(PlacedFurniture3D)).toBeUndefined()
  })
  it('gives the pointer to the piece of furniture in the hand', () => {
    const own = { ...scene, placedFurniture: [{ id: 'f1', kind: 'sofa', center: { x: 10, y: 10 }, turn_degrees: 0 }] }, tools = {}, placing = { piece: own.placedFurniture[0], grip: { current: null }, onPlace: vi.fn() }
    render(<StudioCanvas scene={own} furniture={[{ kind: 'sofa', center: { x: 1, y: 1 }, turn_degrees: 0 }]} furnitureTools={tools} placing={placing} navigationMode="move"/>)
    expect(part(CarriedFurniture3D)).toMatchObject({ piece: placing.piece, tools, grip: placing.grip, onPlace: placing.onPlace })
    expect(part(PlacePlane3D)).toBeUndefined()
    expect(part(PlacedFurniture3D).liftedId).toBe('f1'); expect(part(CanonicalScene)).toMatchObject({ furniture: [], liftedId: 'f1' })
  })
  it('takes the knob of the furniture before a device, and a device before what stands in front of it', () => {
    render(<StudioCanvas scene={scene}/>)
    const hit = (name, userData = {}) => ({ object: { name, userData, parent: null } }), store = { getState: () => ({}), setState() {} }, { filter } = canvas().events(store)
    expect(filter([hit('wall'), hit('device', { vedDeviceId: 'd' }), hit('floor'), hit('knob', { vedHandle: true })]).map(({ object }) => object.name)).toEqual(['knob', 'device', 'wall', 'floor'])
  })
  it('selects on a click, never at the end of a turn or after a cancelled press', () => {
    const select = vi.fn(), nothing = vi.fn()
    render(<StudioCanvas scene={scene} onSelectSymbol={select} onSelectWall={select} onSelectRoom={select} onSelectNothing={nothing}/>)
    press(10)
    part(CanonicalScene).onSelectSymbol('s1', { delta: 0, button: 0 })
    expect(select).toHaveBeenCalledExactlyOnceWith('s1', { delta: 0, button: 0 })
    part(CanonicalScene).onSelectWall('w1', { delta: 0, button: 0 })
    part(CanonicalScene).onSelectRoom('r1', { delta: 0, button: 0 })
    canvas().onPointerMissed({ button: 0 })
    expect(select).toHaveBeenCalledTimes(3)
    expect(nothing).toHaveBeenCalledOnce()
    press(10, 40)
    part(CanonicalScene).onSelectSymbol('s2', { delta: 30, button: 0 })
    canvas().onPointerMissed({ button: 0 })
    const viewport = screen.getByRole('region', { name: '3D viewer' })
    fireEvent.pointerDown(viewport, { button: 0 })
    fireEvent.pointerCancel(viewport)
    part(CanonicalScene).onSelectSymbol('s2', { delta: 0 })
    expect(select).toHaveBeenCalledTimes(3)
    expect(nothing).toHaveBeenCalledOnce()
  })
  it('lets a wire end be dragged while one thing at most is selected, and holds the camera still', () => {
    const move = vi.fn(), view = render(<StudioCanvas scene={scene} onMoveSymbol={move} onMoveWirePoint={move}/>)
    expect(part(CanonicalScene).onMoveSymbol).toBeUndefined()
    expect(part(DraftWiring3D).onMoveWirePoint).toBe(move)
    expect(part(ViewerCameraControls).enabled).toBe(true)
    act(() => part(CanonicalScene).onDraggingChange(true))
    expect(part(ViewerCameraControls).enabled).toBe(false)
    act(() => part(CanonicalScene).onDraggingChange(false))
    view.rerender(<StudioCanvas scene={scene} onMoveSymbol={move} onMoveWirePoint={move} selectedItems={[{ kind: 'symbol', id: 'a' }, { kind: 'symbol', id: 'b' }]}/>)
    expect(part(CanonicalScene).onMoveSymbol).toBeUndefined()
    expect(part(DraftWiring3D).onMoveWirePoint).toBeUndefined()
  })
  it('keeps the left button for drawing and placing while one of them is on', () => {
    const drawing = { active: true, enabled: true, vertices: [], config: { sceneElevation: 2.8 } }, move = vi.fn(), place = vi.fn()
    const view = render(<StudioCanvas scene={scene} drawing={drawing} navigationMode="wire" onSelectSymbol={vi.fn()} onMoveSymbol={move}/>)
    expect(part(DrawingPlane3D)).toMatchObject({ drawing, tool: 'wire' })
    expect(part(ViewerCameraControls)).toMatchObject({ enabled: true, leftOrbit: false })
    expect(part(CanonicalScene).onSelectSymbol).toBeUndefined()
    expect(part(CanonicalScene).onMoveSymbol).toBeUndefined()
    view.rerender(<StudioCanvas scene={scene} placing={{ family: 'outlet', onPlace: place }} onMoveSymbol={move}/>)
    expect(part(PlacePlane3D)).toMatchObject({ family: 'outlet', onPlace: place })
    expect(part(ViewerCameraControls).leftOrbit).toBe(false)
    expect(part(CanonicalScene).onMoveSymbol).toBeUndefined()
    view.rerender(<StudioCanvas scene={scene} onMoveSymbol={move}/>)
    expect(part(ViewerCameraControls).leftOrbit).toBe(true)
  })
  it('lets only the device be dragged that Move was chosen for, and still turns beside it', () => {
    const move = vi.fn(), place = vi.fn()
    render(<StudioCanvas closeUp scene={scene} navigationMode="move" placing={{ family: 'outlet', moves: 's1', onPlace: place }} onMoveSymbol={move} onSelectSymbol={vi.fn()}/>)
    expect(part(CanonicalScene)).toMatchObject({ onMoveSymbol: move, movingId: 's1', onSelectSymbol: undefined })
    expect(part(PlacePlane3D).moves).toBe('s1')
    expect(part(ViewerCameraControls).leftOrbit).toBe(true)
  })
  it('starts above the plan for the glide, and keeps the camera where it is while the plan changes', () => {
    const room = size => ({ ...scene, rooms: [{ id: 'r1', boundary: [{ x: 0, y: 0 }, { x: size, y: 0 }, { x: size, y: size }] }] })
    const view = render(<StudioCanvas fromTop scene={room(8)}/>)
    expect(canvas().camera.position[0]).toBe(4)
    expect(canvas().camera.position[1]).toBeGreaterThan(10)
    const before = part(ViewerCameraControls)
    view.rerender(<StudioCanvas fromTop scene={room(20)}/>)
    expect(part(ViewerCameraControls).target).toBe(before.target)
    expect(part(ViewerCameraControls).extent).toBe(before.extent)
    expect(part(ViewerCameraControls).box.target).toEqual([10, 0, 10])
  })
  it('asks which one is meant when a wire end is dropped on several things', () => {
    const move = vi.fn(), props = { selectedWireId: 'wire1', onMoveWirePoint: move }
    const view = render(<StudioCanvas scene={scene} {...props}/>)
    const choices = ['device-a', 'device-b'].map(symbolId => ({ kind: 'device', symbolId, terminalId: 'design-anchor', point: { x: 10, y: 20 }, displayPosition: [1, .5, 2] }))
    const ask = () => act(() => part(DraftWiring3D).onChooseWireTarget('wire1', 0, choices))
    ask()
    expect(move).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: /device-b/ })[0])
    expect(move).toHaveBeenCalledExactlyOnceWith('wire1', 0, { x: 1, y: 2 }, { kind: 'device', symbolId: 'device-b', terminalId: 'design-anchor', point: { x: 10, y: 20 } })
    ask()
    fireEvent.keyDown(screen.getAllByRole('button', { name: /device-a/ })[0], { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Choose connection target' })).toBeNull()
    ask()
    view.rerender(<StudioCanvas scene={{ ...scene }} {...props}/>)
    expect(screen.queryByRole('group', { name: 'Choose connection target' })).toBeNull()
  })
})

describe('looking at a device', () => {
  const outlet = { id: 's1', position: [2, 0, 3], presentation: { family: 'outlet', label: 'Duplex outlet' } }, plan = { ...scene, width: 10, depth: 10, unitsPerMeter: 1, symbols: [outlet] }
  const camera = () => ({ current: { visit: vi.fn(), back: vi.fn(), overview: vi.fn() } }), click = { delta: 0, button: 0 }
  const right = (from, to = from) => {
    const viewport = screen.getByRole('region', { name: '3D viewer' })
    fireEvent.pointerDown(viewport, { button: 2, clientX: from, clientY: 10 }); fireEvent.pointerUp(viewport, { button: 2, clientX: to, clientY: 10 })
    act(() => part(CanonicalScene).onSymbolMenu('s1', { button: 2, clientX: to, clientY: 10 }))
  }
  it('flies to the device that is clicked, and back on a click beside everything or Escape', () => {
    const controlsRef = camera(), select = vi.fn()
    render(<StudioCanvas closeUp scene={plan} controlsRef={controlsRef} onSelectSymbol={select}/>)
    press(10); part(CanonicalScene).onSelectSymbol('s1', click)
    expect(select).toHaveBeenCalledExactlyOnceWith('s1', click)
    expect(controlsRef.current.visit.mock.calls[0][1]).toEqual([2, .3, 3])
    canvas().onPointerMissed({ button: 0 })
    expect(controlsRef.current.back).toHaveBeenCalledOnce()
    screen.getByRole('region', { name: '3D viewer' }).focus()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(controlsRef.current.back).toHaveBeenCalledTimes(2)
  })
  it('leaves a device on a click on its wall, and picks the wall when no device is looked at', () => {
    const controlsRef = camera(), wall = vi.fn(), nothing = vi.fn()
    render(<StudioCanvas closeUp scene={plan} controlsRef={controlsRef} onSelectSymbol={vi.fn()} onSelectWall={wall} onSelectNothing={nothing}/>)
    controlsRef.current.back.mockReturnValueOnce(true)
    press(10); part(CanonicalScene).onSelectWall('w1', click)
    expect(nothing).toHaveBeenCalledOnce(); expect(wall).not.toHaveBeenCalled()
    controlsRef.current.back.mockReturnValueOnce(false)
    press(10); part(CanonicalScene).onSelectWall('w1', click)
    expect(wall).toHaveBeenCalledExactlyOnceWith('w1', click)
  })
  it('stays where it is while several are being chosen, after a turn, and where a plan is not looked at this way', () => {
    const controlsRef = camera(), view = render(<StudioCanvas closeUp scene={plan} controlsRef={controlsRef} onSelectSymbol={vi.fn()}/>)
    press(10); part(CanonicalScene).onSelectSymbol('s1', { ...click, shiftKey: true })
    press(10, 60); part(CanonicalScene).onSelectSymbol('s1', click)
    view.rerender(<StudioCanvas scene={plan} controlsRef={controlsRef} onSelectSymbol={vi.fn()}/>)
    press(10); part(CanonicalScene).onSelectSymbol('s1', click)
    expect(controlsRef.current.visit).not.toHaveBeenCalled()
    expect(part(CanonicalScene).onSymbolMenu).toBeUndefined()
  })
  it('opens a menu on a short right click, not after sliding', () => {
    const controlsRef = camera(), ask = vi.fn()
    render(<StudioCanvas closeUp scene={plan} controlsRef={controlsRef} onAskMove={ask}/>)
    right(10, 60); expect(screen.queryByRole('menu')).toBeNull()
    right(10); expect(screen.getByRole('menu', { name: 'Duplex outlet' })).toBeTruthy()
    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Look closer', 'Move', 'Whole plan'])
    expect(document.activeElement.textContent).toBe('Look closer')
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' }); fireEvent.click(document.activeElement)
    expect(ask).toHaveBeenCalledExactlyOnceWith('s1'); expect(screen.queryByRole('menu')).toBeNull()
    right(10); fireEvent.keyDown(document.activeElement, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull(); expect(controlsRef.current.back).not.toHaveBeenCalled()
    right(10); fireEvent.click(screen.getByRole('menuitem', { name: 'Whole plan' }))
    expect(controlsRef.current.overview).toHaveBeenCalledOnce()
  })
  const lamp = { ...outlet, presentation: { family: 'round-light', label: 'Downlight' } }, lamps = { ...plan, rooms: [{ id: 'r', name: 'Hall', boundary: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }] }], symbols: [lamp, { ...lamp, id: 's2' }, { ...outlet, id: 's3' }] }
  it('switches the lamp that is clicked, selects it, and leaves the camera where it is', () => {
    const controlsRef = camera(), select = vi.fn(), onSwitchLight = vi.fn()
    const view = render(<StudioCanvas closeUp scene={lamps} controlsRef={controlsRef} onSelectSymbol={select} onSwitchLight={onSwitchLight} lights={LAMPS_OFF}/>)
    expect(part(Lamps3D).lamps).toEqual([])
    press(10); part(CanonicalScene).onSelectSymbol('s1', click)
    expect(onSwitchLight).toHaveBeenCalledExactlyOnceWith('s1'); expect(select).toHaveBeenCalledExactlyOnceWith('s1', click)
    expect(controlsRef.current.visit).not.toHaveBeenCalled()
    // Another device is looked at, as before.
    press(10); part(CanonicalScene).onSelectSymbol('s3', click)
    expect(controlsRef.current.visit).toHaveBeenCalledOnce(); expect(onSwitchLight).toHaveBeenCalledOnce()
    view.rerender(<StudioCanvas closeUp night scene={lamps} controlsRef={camera()} onSwitchLight={onSwitchLight} lights={switchLamp(LAMPS_OFF, 's1')}/>)
    expect(part(Lamps3D)).toMatchObject({ night: true, lamps: [{ id: 's1' }] })
    expect(part(StudioLight).night).toBe(true)
  })
  it('never switches a lamp at the end of a turn, while several are being chosen, or where lamps cannot be switched', () => {
    const controlsRef = camera(), onSwitchLight = vi.fn(), props = { closeUp: true, scene: lamps, controlsRef, onSelectSymbol: vi.fn() }, view = render(<StudioCanvas {...props} onSwitchLight={onSwitchLight}/>)
    press(10, 60); part(CanonicalScene).onSelectSymbol('s1', click)
    press(10); part(CanonicalScene).onSelectSymbol('s1', { ...click, ctrlKey: true })
    expect(onSwitchLight).not.toHaveBeenCalled(); expect(controlsRef.current.visit).not.toHaveBeenCalled()
    view.rerender(<StudioCanvas {...props}/>)
    press(10); part(CanonicalScene).onSelectSymbol('s1', click)
    expect(controlsRef.current.visit).toHaveBeenCalledOnce()
    expect(screen.queryByRole('group', { name: 'Lights on the plan' })).toBeNull()
  })
  it('keeps Look closer for a lamp in its menu, without a switch', () => {
    const controlsRef = camera()
    render(<StudioCanvas closeUp scene={lamps} controlsRef={controlsRef} onSwitchLight={vi.fn()} lights={LAMPS_OFF}/>)
    right(10); expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Look closer', 'Whole plan'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Look closer' }))
    expect(controlsRef.current.visit).toHaveBeenCalledOnce()
  })
  it('gives the keyboard and a screen reader every lamp, whether it is on, and one stop of the Tab key', () => {
    const onSwitchLight = vi.fn(), select = vi.fn()
    render(<StudioCanvas closeUp scene={lamps} controlsRef={camera()} onSelectSymbol={select} onSwitchLight={onSwitchLight} lights={switchLamp(LAMPS_OFF, 's2')}/>)
    const [one, two, ...rest] = within(screen.getByRole('group', { name: 'Lights on the plan' })).getAllByRole('button')
    expect(rest).toEqual([])
    expect([one, two].map(button => [button.textContent, button.getAttribute('aria-pressed'), button.tabIndex])).toEqual([['Downlight, Hall, 1', 'false', 0], ['Downlight, Hall, 2', 'true', -1]])
    act(() => one.focus())
    expect(part(LampMark)).toBeTruthy() // A ring shows which lamp it is.
    fireEvent.keyDown(one, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(two); expect(two.tabIndex).toBe(0)
    fireEvent.click(two)
    expect(onSwitchLight).toHaveBeenCalledExactlyOnceWith('s2'); expect(select).toHaveBeenCalledExactlyOnceWith('s2')
    fireEvent.keyDown(two, { key: 'End' }); fireEvent.keyDown(two, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(one)
    act(() => one.blur())
    expect(part(LampMark)).toBeUndefined()
  })
  it('opens the menu when a finger is held on a device, without Move for someone who may only look', () => {
    vi.useFakeTimers()
    try {
      render(<StudioCanvas closeUp scene={plan} controlsRef={camera()}/>)
      const viewport = screen.getByRole('region', { name: '3D viewer' }), hold = () => {
        fireEvent.pointerDown(viewport, { button: 0, pointerType: 'touch', clientX: 10, clientY: 10 })
        part(CanonicalScene).onPressSymbol('s1', { pointerType: 'touch', clientX: 10, clientY: 10 })
      }
      hold(); fireEvent.pointerMove(viewport, { clientX: 60, clientY: 10 }); act(() => vi.advanceTimersByTime(700))
      expect(screen.queryByRole('menu')).toBeNull()
      fireEvent.pointerUp(viewport, { clientX: 60, clientY: 10 })
      hold(); act(() => vi.advanceTimersByTime(700))
      expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Look closer', 'Whole plan'])
    } finally { vi.useRealTimers() }
  })
})
