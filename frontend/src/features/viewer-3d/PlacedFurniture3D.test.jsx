/* @vitest-environment jsdom */
import { act, createRoot, events, extend } from '@react-three/fiber'
import * as THREE from 'three'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { furniturePiece } from '../furniture/catalog.js'
import { SampleFurniture3D } from './FurnitureModels3D.jsx'
import { CarriedFurniture3D, PlacedFurniture3D } from './PlacedFurniture3D.jsx'

// Every file holds one box here, as large as its piece.
vi.mock('./loadModel.js', async () => {
  const { BoxGeometry, Group, Mesh, MeshStandardMaterial } = await import('three'), { FURNITURE } = await import('../furniture/catalog.js')
  return { readModel: async url => {
    const [wide, deep, high] = FURNITURE.find(({ model }) => model === url).size
    return new Group().add(new Mesh(new BoxGeometry(wide, high, deep).translate(0, high / 2, 0), new MeshStandardMaterial({ color: '#a77d53', roughness: .6 })))
  } }
})

const { Box3, Matrix4, PerspectiveCamera, Ray, Raycaster, Vector2, Vector3 } = THREE
let root, store, page
beforeAll(() => { extend(THREE); globalThis.IS_REACT_ACT_ENVIRONMENT = true })
beforeEach(async () => {
  page = document.body.appendChild(Object.assign(document.createElement('section'), { tabIndex: 0 })); page.dataset.viewer3d = ''; page.setAttribute('data-viewer-3d', '')
  const camera = new PerspectiveCamera(42, 4 / 3, .01, 100)
  camera.position.set(5, 8, 10); camera.lookAt(5, 0, 4); camera.updateMatrixWorld()
  root = createRoot(document.createElement('canvas'))
  await root.configure({ gl: { domElement: document.createElement('canvas'), render() {}, setSize() {}, setPixelRatio() {}, dispose() {} }, camera, events, frameloop: 'never', size: { width: 800, height: 600, top: 0, left: 0 } })
})
afterEach(async () => { await act(async () => root.unmount()); page.remove(); vi.useRealTimers() })

const show = element => act(async () => { store = root.render(element); await new Promise(done => setTimeout(done)) })
const find = (name, from = store.getState().scene) => from.getObjectByName(name)
const meshOf = kind => { let found; store.getState().scene.traverse(object => { if (object.isInstancedMesh && object.userData.pieces[0].kind === kind) found = object }); return found }
const send = (object, name, event) => act(async () => { object.__r3f.handlers[name]({ stopPropagation() {}, ...event }) })
const press = (key, more) => act(async () => { page.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })) })

// A sheet of 1000 by 800 pixels, 50 of them make a meter, and one wall across it.
const wall = { id: 'w', start: { x: 0, y: 100 }, end: { x: 1000, y: 100 }, estimated_thickness_pixels: 10 }
const bed = { id: 'furniture-0001', kind: 'bed_double', center: { x: 200, y: 400 }, turn_degrees: 0, source: 'manual' }, [, deep] = furniturePiece('bed_double').size
const plan = furniture => ({ sourceScale: .01, unitsPerMeter: .5, pixelsPerMeter: 50, elevation: 0, width: 10, depth: 8, placedFurniture: furniture })
const toolsFor = (furniture, more) => ({ walls: [wall], snapping: true, furniture, width: 1000, height: 800, onUpdate: vi.fn(), onTurn: vi.fn(), onDelete: vi.fn(), ...more })
const atWall = 105 + (deep / 2 + .01) * 50
const target = { setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn() }
/** The pointer over a spot of the drawing, straight from above. `screen` is where it is on the screen. */
const over = (x, y, screen = 0) => ({ button: 0, pointerId: 1, clientX: screen, clientY: 0, target, point: new Vector3(x / 100, 0, y / 100), ray: new Ray(new Vector3(x / 100, 9, y / 100), new Vector3(0, -1, 0)) })
const spot = name => find(name).position.toArray().map(value => Math.round(value * 1000) / 1000)

describe('the furniture of a plan in 3D', () => {
  it('stands where the plan has it, looks the same way and has its own size', async () => {
    const furniture = [{ ...bed, turn_degrees: 90 }, { ...bed, id: 'furniture-0002', center: { x: 600, y: 400 } }, { id: 'furniture-0003', kind: 'wardrobe', center: { x: 500, y: 200 }, turn_degrees: 0, size_meters: [3, .6, 2.4], source: 'manual' }]
    await show(<PlacedFurniture3D scene={plan(furniture)}/>)
    const beds = meshOf('bed_double'), where = new Matrix4()
    expect(beds.count).toBe(2) // Two beds, drawn in one go.
    beds.getMatrixAt(0, where)
    expect(new Vector3().setFromMatrixPosition(where).toArray()).toEqual([2, 0, 4])
    const front = new Vector3(0, 0, 1).transformDirection(where)
    expect(front.x).toBeCloseTo(-1); expect(front.z).toBeCloseTo(0) // A quarter to the right on the plan: its front looks left.
    const own = new Box3().setFromObject(meshOf('wardrobe')).getSize(new Vector3())
    expect([own.x, own.z, own.y].map(value => Math.round(value * 100) / 100)).toEqual([1.5, .3, 1.2])
  })
  it('throws a shadow, but a rug does not', async () => {
    await show(<PlacedFurniture3D scene={plan([bed, { ...bed, id: 'furniture-0002', kind: 'rug' }])}/>)
    expect([meshOf('bed_double').castShadow, meshOf('rug').castShadow]).toEqual([true, false])
  })
  it('is chosen with a click, and lets a click through where nothing can be chosen', async () => {
    const furniture = [bed, { ...bed, id: 'furniture-0002', center: { x: 600, y: 400 } }], select = vi.fn(), scene = plan(furniture)
    await show(<PlacedFurniture3D scene={scene} onSelect={select}/>)
    await send(find('furniture-models'), 'onClick', { object: meshOf('bed_double'), instanceId: 1 })
    expect(select).toHaveBeenCalledExactlyOnceWith('furniture-0002', expect.anything())
    expect(find('furniture-frame')).toBeUndefined()
    await show(<PlacedFurniture3D scene={scene} onSelect={select} chosenId="furniture-0002"/>)
    expect(find('furniture-frame')).toBeTruthy(); expect(spot('furniture-chosen')).toEqual([6, 0, 4])
    expect(find('furniture-turn')).toBeUndefined() // Someone who may only look gets no knob.
    await show(<PlacedFurniture3D scene={scene}/>)
    expect(find('furniture-models').__r3f.eventCount).toBe(0)
  })
  it('draws sample furniture the same way, lets every click through it, and leaves it alone when something else changes', async () => {
    const sample = { kind: 'bed_double', center: { x: 600, y: 400 }, turn_degrees: 0, room: 'r' }, where = new Matrix4()
    await show(<SampleFurniture3D pieces={[sample]} scene={plan([])}/>)
    const drawn = meshOf('bed_double')
    drawn.getMatrixAt(0, where)
    expect(new Vector3().setFromMatrixPosition(where).toArray()).toEqual([6, 0, 4])
    expect(find('furniture-models').__r3f.eventCount).toBe(0)
    await show(<SampleFurniture3D pieces={[{ ...sample }]} scene={plan([bed])}/>)
    expect(meshOf('bed_double')).toBe(drawn)
    await show(<SampleFurniture3D pieces={[{ ...sample, center: { x: 500, y: 400 } }]} scene={plan([bed])}/>)
    expect(meshOf('bed_double')).not.toBe(drawn)
  })
})

describe('changing the chosen piece', () => {
  const open = async (furniture = [bed], more) => {
    const tools = toolsFor(furniture, more), dragging = vi.fn()
    const draw = list => show(<PlacedFurniture3D scene={plan(list)} chosenId={bed.id} tools={tools} onSelect={vi.fn()} onDraggingChange={dragging}/>)
    await draw(furniture)
    return { tools, dragging, draw, body: () => find('furniture-models', find('furniture-chosen')), knob: () => find('furniture-turn') }
  }
  it('drags it over the floor, tells the plan once, and leaves it there until the plan has it', async () => {
    const { tools, dragging, draw, body } = await open()
    await send(body(), 'onPointerDown', over(210, 420)); await send(body(), 'onPointerMove', over(260, 470, 40)); await send(body(), 'onPointerMove', over(310, 520, 80))
    expect(spot('furniture-chosen')).toEqual([3, 0, 5]); expect(tools.onUpdate).not.toHaveBeenCalled()
    await send(body(), 'onPointerUp', over(310, 520, 80))
    expect(tools.onUpdate).toHaveBeenCalledExactlyOnceWith({ ...bed, center: { x: 300, y: 500 } })
    expect(dragging.mock.calls).toEqual([[true, bed.id], [false]]); expect(spot('furniture-chosen')).toEqual([3, 0, 5])
    await draw([{ ...bed, center: { x: 700, y: 500 } }])
    expect(spot('furniture-chosen')).toEqual([7, 0, 5])
  })
  it('goes back when the plan did not take the change', async () => {
    const { body } = await open()
    vi.useFakeTimers()
    await send(body(), 'onPointerDown', over(200, 400)); await send(body(), 'onPointerMove', over(300, 500, 40)); await send(body(), 'onPointerUp', over(300, 500, 40))
    expect(spot('furniture-chosen')).toEqual([3, 0, 5])
    await act(async () => { vi.advanceTimersByTime(600) })
    expect(spot('furniture-chosen')).toEqual([2, 0, 4])
  })
  it('goes against a wall it comes near, unless that is switched off', async () => {
    for (const [snapping, y] of [[true, Math.round(atWall * 100) / 100], [false, 170]]) {
      const { tools, body } = await open([bed], { snapping })
      await send(body(), 'onPointerDown', over(200, 400)); await send(body(), 'onPointerMove', over(400, 170, 90)); await send(body(), 'onPointerUp', over(400, 170, 90))
      expect(tools.onUpdate).toHaveBeenCalledExactlyOnceWith({ ...bed, center: { x: 400, y } })
    }
  })
  it.each(['Escape', 'blur', 'cancel'])('puts it back on %s', async way => {
    const { tools, dragging, body } = await open()
    await send(body(), 'onPointerDown', over(200, 400)); await send(body(), 'onPointerMove', over(300, 500, 40))
    if (way === 'Escape') await press('Escape'); else if (way === 'blur') await act(async () => { window.dispatchEvent(new Event('blur')) }); else await send(body(), 'onPointerCancel', over(300, 500, 40))
    await send(body(), 'onPointerUp', over(300, 500, 40))
    expect(tools.onUpdate).not.toHaveBeenCalled(); expect(spot('furniture-chosen')).toEqual([2, 0, 4]); expect(dragging).toHaveBeenLastCalledWith(false)
  })
  it('stays where it is after a small shake, and with another button', async () => {
    const { tools, body } = await open()
    await send(body(), 'onPointerDown', over(200, 400)); await send(body(), 'onPointerMove', over(203, 400, 3)); await send(body(), 'onPointerUp', over(203, 400, 3))
    await send(body(), 'onPointerDown', { ...over(200, 400), button: 2 }); await send(body(), 'onPointerMove', { ...over(300, 400, 60), button: 2 }); await send(body(), 'onPointerUp', { ...over(300, 400, 60), button: 2 })
    expect(tools.onUpdate).not.toHaveBeenCalled()
  })
  it('turns its front to where the knob is pulled', async () => {
    const { tools, knob } = await open()
    await send(knob(), 'onPointerDown', over(200, 470)); await send(knob(), 'onPointerMove', over(80, 403, 90))
    expect(find('furniture-chosen').rotation.y).toBeCloseTo(-Math.PI / 2)
    await send(knob(), 'onPointerUp', over(80, 403, 90))
    expect(tools.onUpdate).toHaveBeenCalledExactlyOnceWith({ ...bed, turn_degrees: 90 })
  })
  it('never puts the knob on the piece it belongs to, whichever way that faces', async () => {
    const covered = [], sight = new Raycaster()
    for (const kind of ['night_table', 'plant', 'bookshelf', 'wardrobe']) for (let turn = 0; turn < 360; turn += 45) {
      const item = { ...bed, kind, center: { x: 500, y: 400 }, turn_degrees: turn }
      await show(<PlacedFurniture3D scene={plan([item])} chosenId={bed.id} tools={toolsFor([item])} onSelect={vi.fn()}/>)
      const { advance, camera, scene } = store.getState(); advance(1); scene.updateMatrixWorld(true)
      const seen = spot => spot.project(camera), { x, y } = seen(find('furniture-turn').getWorldPosition(new Vector3())), middle = seen(new Vector3(5, furniturePiece(kind).size[2] / 4, 4))
      sight.setFromCamera(new Vector2(x, y), camera)
      // The knob is 46 pixels wide, so the middle of the piece stays free to take it there.
      if (sight.intersectObject(meshOf(kind)).length || Math.hypot((x - middle.x) * 400, (y - middle.y) * 300) < 23) covered.push(`${kind} ${turn}°`)
    }
    expect(covered).toEqual([])
  })
  it('keeps the knob at one distance on the screen, however far the camera is', async () => {
    const rug = { ...bed, kind: 'rug' }, { knob } = await open([rug]), { camera, advance } = store.getState(), gap = () => {
      act(() => advance(0))
      const front = new Vector3(2, 0, 4 + (furniturePiece('rug').size[1] / 2 + .09) * .5).project(camera), end = knob().getWorldPosition(new Vector3()).project(camera)
      return Math.hypot((end.x - front.x) * 400, (end.y - front.y) * 300)
    }
    camera.position.set(2, 6, 4.001); camera.lookAt(2, 0, 4); camera.updateMatrixWorld(); gap()
    expect(gap()).toBeCloseTo(24, 0)
    camera.position.set(2, 18, 4.001); camera.updateMatrixWorld(); gap()
    expect(gap()).toBeCloseTo(24, 0)
  })
  it('turns with R, also while it is dragged, and goes with Delete', async () => {
    const { tools, body } = await open()
    await press('r'); await press('R', { shiftKey: true })
    expect(tools.onTurn.mock.calls).toEqual([[90], [-90]])
    await send(body(), 'onPointerDown', over(200, 400)); await send(body(), 'onPointerMove', over(300, 500, 40)); await press('r'); await press('Delete'); await send(body(), 'onPointerUp', over(300, 500, 40))
    expect(tools.onUpdate).toHaveBeenCalledExactlyOnceWith({ ...bed, center: { x: 300, y: 500 }, turn_degrees: 90 }); expect(tools.onDelete).not.toHaveBeenCalled()
    const field = page.appendChild(document.createElement('input'))
    await act(async () => { field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })) })
    expect(tools.onDelete).not.toHaveBeenCalled()
    await press('Delete')
    expect(tools.onDelete).toHaveBeenCalledExactlyOnceWith(bed.id)
  })
})

describe('the piece in the hand', () => {
  const open = async (piece, furniture = [], more) => {
    const place = vi.fn(), grip = { current: null }, tools = toolsFor(furniture, more)
    await show(<CarriedFurniture3D scene={plan(furniture)} piece={piece} tools={tools} grip={grip} onPlace={place}/>)
    return { place, grip, floor: find('place-plane') }
  }
  it('goes along with the pointer, and a click puts it down', async () => {
    const { place, floor } = await open({ kind: 'bed_double' })
    expect(find('furniture-chosen')).toBeUndefined()
    await send(floor, 'onPointerMove', over(500, 400)); expect(spot('furniture-chosen')).toEqual([5, 0, 4])
    await send(floor, 'onPointerOut'); expect(find('furniture-chosen')).toBeUndefined()
    await send(floor, 'onPointerMove', over(600, 170))
    await send(floor, 'onClick', { ...over(600, 170), delta: 0 })
    expect(place).toHaveBeenCalledExactlyOnceWith({ center: { x: 600, y: Math.round(atWall * 100) / 100 }, turn_degrees: 0 })
    expect(find('furniture-chosen')).toBeUndefined() // It hides what was just placed no longer.
  })
  it('turns with R and with the button of the hint', async () => {
    const { place, grip, floor } = await open({ kind: 'sofa' })
    await send(floor, 'onPointerMove', over(500, 500)); await press('r'); await act(async () => grip.current(90))
    expect(find('furniture-chosen').rotation.y).toBeCloseTo(-Math.PI)
    await send(floor, 'onClick', { ...over(500, 500), delta: 0 })
    expect(place).toHaveBeenCalledExactlyOnceWith({ center: { x: 500, y: 500 }, turn_degrees: 180 })
  })
  it('goes with the arrow keys as the camera sees it, and down with Enter', async () => {
    const { place } = await open({ kind: 'armchair' })
    await press('ArrowUp'); const [x, , y] = spot('furniture-chosen')
    expect(x).toBeCloseTo(5, 1); expect(y).toBeCloseTo(4 - .05, 1) // From the middle of the view, 10 cm away from the camera.
    await press('ArrowRight'); await press('ArrowRight', { shiftKey: true })
    expect(spot('furniture-chosen')[0]).toBeCloseTo(x + .055, 3)
    await press('Enter')
    expect(place).toHaveBeenCalledOnce(); expect(place.mock.calls[0][0].center.x).toBeCloseTo(x * 100 + 5.5, 1)
  })
  it('starts from its own place when it is moved, and nothing else of the plan changes', async () => {
    const other = { ...bed, id: 'furniture-0002', center: { x: 700, y: 400 } }, { place, floor } = await open(bed, [bed, other])
    expect(spot('furniture-chosen')).toEqual([2, 0, 4])
    await send(floor, 'onClick', { ...over(450, 600), delta: 0 })
    expect(place).toHaveBeenCalledExactlyOnceWith({ center: { x: 450, y: 600 }, turn_degrees: 0 })
  })
})

// The tests above call the handlers themselves. Here the canvas gets what a browser sends, and the library looks for what lies
// under the pointer, or for what has hold of it.
describe('With the real events of the canvas', () => {
  const plant = { id: 'furniture-0007', kind: 'plant', center: { x: 200, y: 400 }, turn_degrees: 0, source: 'manual' }, top = furniturePiece('plant').size[2] * .5
  /** The pointer over a spot of the drawing, as high as the top of the plant. */
  const pointer = (type, x, y) => act(async () => {
    const { advance, camera, events: { connected }, scene } = store.getState(), seen = new Vector3(x / 100, top, y / 100).project(camera), event = new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: (seen.x + 1) * 400, clientY: (1 - seen.y) * 300 })
    advance(1); scene.updateMatrixWorld(true) // A drawn frame gives the knob its size.
    Object.defineProperties(event, { offsetX: { value: event.clientX }, offsetY: { value: event.clientY } })
    connected.dispatchEvent(event)
  })
  it('a piece stays in the hand when the pointer runs ahead of it, and is let go beside it', async () => {
    const tools = toolsFor([plant]), dragging = vi.fn(), canvas = Object.assign(document.createElement('canvas'), target)
    await show(<PlacedFurniture3D scene={plan([plant])} chosenId={plant.id} tools={tools} onSelect={vi.fn()} onDraggingChange={dragging}/>)
    store.getState().events.connect(canvas)
    const mesh = meshOf('plant')
    await pointer('pointerdown', 200, 400); expect(dragging).toHaveBeenLastCalledWith(true, plant.id)
    await pointer('pointermove', 220, 400); expect(spot('furniture-chosen')).toEqual([2.2, 0, 4])
    await pointer('pointermove', 600, 650); expect(spot('furniture-chosen')).toEqual([6, 0, 6.5])
    await pointer('pointerup', 640, 650)
    expect(dragging).toHaveBeenLastCalledWith(false)
    expect(tools.onUpdate).toHaveBeenCalledExactlyOnceWith({ ...plant, center: { x: 600, y: 650 } })
    await pointer('pointermove', 300, 300); expect(spot('furniture-chosen')).toEqual([6, 0, 6.5])
    expect(meshOf('plant')).toBe(mesh) // A new one would have lost the pointer.
  })
  it('a piece goes back when its tools are taken away while it is held', async () => {
    const tools = toolsFor([plant]), dragging = vi.fn(), canvas = Object.assign(document.createElement('canvas'), target), view = given => <PlacedFurniture3D scene={plan([plant])} chosenId={plant.id} tools={given} onSelect={vi.fn()} onDraggingChange={dragging}/>
    await show(view(tools)); store.getState().events.connect(canvas)
    await pointer('pointerdown', 200, 400); await pointer('pointermove', 600, 650); expect(spot('furniture-chosen')).toEqual([6, 0, 6.5])
    await show(view(null)); expect(spot('furniture-chosen')).toEqual([2, 0, 4]); expect(dragging).toHaveBeenLastCalledWith(false)
    await show(view(tools)); await pointer('pointermove', 210, 400)
    expect(spot('furniture-chosen')).toEqual([2, 0, 4]); expect(tools.onUpdate).not.toHaveBeenCalled()
  })
})
