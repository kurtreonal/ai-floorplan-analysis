/* @vitest-environment jsdom */

import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx'

vi.mock('react-konva', () => {
  const container = (name) => function MockContainer({ children, ...props }) {
    return <div data-konva={name} data-name={props.name} ref={(node) => { if (node) node.konvaProps = props }} onClick={props.onClick}>{children}</div>
  }
  const shape = (name) => function MockShape({ text, ...props }) {
    return <span data-konva={name} {...props} ref={node => { if (node) node.konvaProps = props }}>{text}</span>
  }
  return {
    Stage: container('Stage'),
    Layer: container('Layer'),
    Group: container('Group'),
    Image: shape('Image'),
    Line: shape('Line'),
    Rect: shape('Rect'),
    Circle: shape('Circle'),
    Text: shape('Text'),
    Arrow: shape('Arrow'),
  }
})

import { PlanCanvas } from './PlanCanvas.jsx'

describe('PlanCanvas', () => {
  it('does not render or leave hit targets for deleted walls, even with stale selection',()=>{
    const before=structuredClone(mockDraft)
    const {container}=render(<PlanCanvas width={400} height={300} draft={mockDraft}
      layers={{walls:true,symbols:false,rooms:false,source:false}} selected={{kind:'wall',id:'wall-0002'}} tool="select" />)
    expect(container.querySelector('[name="wall-centerline-wall-0001"]')).not.toBeNull()
    expect(container.querySelector('[name="wall-centerline-wall-0002"]')).toBeNull()
    expect(container.querySelector('[name="wall-description-wall-0002"]')).toBeNull()
    expect(mockDraft).toEqual(before)
  })
  it('draws suggested devices as something to answer, and Delete removes the chosen one',()=>{
    const choose=vi.fn(),remove=vi.fn(),draft={...mockDraft,proposals:[{id:'manual-symbol-0009',center:{x:40,y:50}}]}
    const {container,rerender}=render(<PlanCanvas width={400} height={300} draft={draft} layers={{symbols:true}} tool="select" onSelect={choose} onUpdateSymbol={vi.fn()}/>)
    const mark=container.querySelector('[data-name="proposal-manual-symbol-0009"]')
    expect(mark.querySelector('[data-name="device-question"]')).not.toBeNull()
    expect(mark.konvaProps.draggable).toBeUndefined()
    act(()=>mark.konvaProps.onClick({}))
    expect(choose.mock.calls[0][0]).toEqual({kind:'proposal',id:'manual-symbol-0009'})
    rerender(<PlanCanvas width={400} height={300} draft={draft} layers={{symbols:true}} tool="select" selected={{kind:'proposal',id:'manual-symbol-0009'}} onDeleteSymbol={remove}/>)
    fireEvent.keyDown(window,{key:'Delete'})
    expect(remove).toHaveBeenCalledWith('manual-symbol-0009')
  })
  it('does not consume editing shortcuts while the 3D view owns keyboard input',()=>{
    const remove=vi.fn(),change=vi.fn()
    const {rerender}=render(<PlanCanvas active={false} width={400} height={300} draft={mockDraft}
      selected={{kind:'wall',id:'wall-0001'}} tool="draw" onDeleteWall={remove} onToolChange={change} />)
    fireEvent.keyDown(window,{key:'Delete'});fireEvent.keyDown(window,{key:'Escape'})
    expect(remove).not.toHaveBeenCalled();expect(change).not.toHaveBeenCalled()
    rerender(<PlanCanvas active width={400} height={300} draft={mockDraft}
      selected={{kind:'wall',id:'wall-0001'}} tool="select" onDeleteWall={remove} />)
    fireEvent.keyDown(window,{key:'Delete'})
    expect(remove).toHaveBeenCalledWith('wall-0001')
  })
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  const mockDraft = {
    walls: [
      {
        id: 'wall-0001',
        disposition: 'accepted',
        start: { x: 50, y: 50 },
        end: { x: 250, y: 50 },
        estimated_thickness_pixels: 14,
      },
      {
        id: 'wall-0002',
        disposition: 'rejected',
        start: { x: 50, y: 50 },
        end: { x: 50, y: 200 },
      },
    ],
    rooms: [
      {
        id: 'room-0001',
        disposition: 'accepted',
        name: 'Office',
        boundary: [
          { x: 50, y: 50 },
          { x: 250, y: 50 },
          { x: 250, y: 200 },
          { x: 50, y: 200 },
        ],
      },
    ],
    symbols: [
      {
        id: 'sym-0001',
        disposition: 'accepted',
        center: { x: 100, y: 100 },
      },
    ],
  }

  it('previews and places in inverse-transformed source coordinates, ignores toolbar and cancels from chooser', () => {
    const place = vi.fn(), change = vi.fn()
    const {container,rerender} = render(<><select aria-label="chooser"><option>Device</option></select>
      <PlanCanvas width={400} height={300} draft={mockDraft} tool="place-device"
        placementPresentation={{family:'switch',label:'Switch'}} onPlaceDevice={place} onToolChange={change} /></>)
    let pointer = {x:180,y:160}
    const stageModel = {getPointerPosition:()=>pointer,
      getAbsoluteTransform:()=>({copy:()=>({invert:()=>({point:p=>({x:(p.x-100)/2,y:(p.y-40)/2})})})})}
    const event = {target:{getStage:()=>stageModel}}
    const stage = container.querySelector('[data-konva="Stage"]')
    act(()=>stage.konvaProps.onMouseMove(event))
    const preview = container.querySelector('[data-name="device-placement-preview"]')
    expect(preview.konvaProps.x).toBe(40)
    expect(preview.konvaProps.y).toBe(60)
    fireEvent.click(screen.getByRole('button',{name:'Zoom in'}))
    expect(place).not.toHaveBeenCalled()
    pointer = {x:50,y:20}
    act(()=>stage.konvaProps.onClick(event))
    expect(place).not.toHaveBeenCalled()
    pointer = {x:180,y:160}
    act(()=>stage.konvaProps.onClick(event))
    expect(place).toHaveBeenCalledWith({x:40,y:60})
    fireEvent.keyDown(screen.getByLabelText('chooser'),{key:'Escape'})
    expect(change).toHaveBeenCalledWith('select')
    rerender(<PlanCanvas width={400} height={300} draft={mockDraft} tool="move" layers={{symbols:true}} />)
    expect(container.querySelector('[data-name="device-sym-0001"]').konvaProps.draggable).toBe(false)
  })

  it('commits exact magnetized symbol and wire anchors from slightly offset clicks', () => {
    const onAddWire = vi.fn()
    const source = {...mockDraft,wirings:[{id:'w',points:[{x:200,y:100},{x:200,y:200}]}]}
    const { container } = render(<PlanCanvas width={400} height={300} draft={source} tool="wire" onAddWire={onAddWire} />)
    const stage = container.querySelector('[data-konva="Stage"]')
    let point = {x:104,y:99}
    const realStage = {getPointerPosition:() => point,getAbsoluteTransform:() => ({copy:() => ({invert:() => ({point:p => p})})})}
    act(() => stage.konvaProps.onClick({target:{getStage:() => realStage}}))
    point = {x:204,y:101}
    act(() => stage.konvaProps.onClick({target:{getStage:() => realStage}}))
    expect(onAddWire).not.toHaveBeenCalled()
    fireEvent.keyDown(window,{key:'Enter'})
    expect(onAddWire).toHaveBeenCalledWith([{x:100,y:100},{x:200,y:100}],expect.arrayContaining([expect.objectContaining({snap:expect.objectContaining({id:'w'})})]))
    expect(source.symbols[0].center).toEqual({x:100,y:100})
  })
  it('continues for multiple clicks, previews, backspaces and finishes only committed vertices on Escape',()=>{
    const add=vi.fn(), change=vi.fn()
    const {container}=render(<PlanCanvas width={400} height={300} draft={{...mockDraft,symbols:[],wirings:[]}} tool="wire" onAddWire={add} onToolChange={change} />)
    const stage=container.querySelector('[data-konva="Stage"]')
    let point={x:20,y:20}
    const real={getPointerPosition:()=>point,getAbsoluteTransform:()=>({copy:()=>({invert:()=>({point:p=>p})})})}
    const event={target:{getStage:()=>real}}
    for(const p of [{x:20,y:20},{x:80,y:20},{x:80,y:80},{x:140,y:80}]){point=p;act(()=>stage.konvaProps.onClick(event))}
    expect(add).not.toHaveBeenCalled()
    expect(container.querySelector('[name="wire-committed-preview"]')).toBeTruthy()
    fireEvent.keyDown(window,{key:'Backspace'})
    point={x:150,y:100};act(()=>stage.konvaProps.onMouseMove(event))
    fireEvent.keyDown(window,{key:'Escape'})
    expect(add.mock.calls[0][0]).toEqual([{x:20,y:20},{x:80,y:20},{x:80,y:80}])
    expect(change).toHaveBeenCalledWith('select')
  })
  it('magnetizes an existing endpoint in zoomed source space, previews and commits without moving the device', () => {
    const onMove = vi.fn()
    const source = {...mockDraft,wirings:[{id:'w',points:[{x:40,y:100},{x:200,y:100}]}]}
    const {container} = render(<PlanCanvas width={400} height={300} draft={source}
      selected={{kind:'wiring',id:'w'}} tool="select" layers={{wirings:true,symbols:true}} onMoveWirePoint={onMove} />)
    const handle = container.querySelector('[name="wiring-point-0"]').konvaProps
    let pos = {x:97,y:101}
    const target = {x:()=>pos.x,y:()=>pos.y,position:p=>{pos=p}}
    act(()=>{handle.onDragStart({target});handle.onDragMove({target})})
    expect(pos).toEqual({x:100,y:100})
    expect(container.querySelector('[name="wire-device-magnet"]')).toBeTruthy()
    act(()=>handle.onDragEnd({target}))
    expect(onMove).toHaveBeenCalledWith('w',0,{x:100,y:100},expect.objectContaining({symbolId:'sym-0001'}))
    expect(container.querySelector('[name="wire-device-magnet"]')).toBeNull()
    expect(source.symbols[0].center).toEqual({x:100,y:100})
    expect(source.wirings[0].points[0]).toEqual({x:40,y:100})
  })
  it('cancels an endpoint magnet on Escape without committing', () => {
    const onMove = vi.fn()
    const source = {...mockDraft,wirings:[{id:'w',points:[{x:40,y:100},{x:200,y:100}]}]}
    const {container} = render(<PlanCanvas width={400} height={300} draft={source}
      selected={{kind:'wiring',id:'w'}} tool="select" layers={{wirings:true}} onMoveWirePoint={onMove} />)
    const handle = container.querySelector('[name="wiring-point-0"]').konvaProps
    let pos = {x:99,y:100}
    const target = {x:()=>pos.x,y:()=>pos.y,position:p=>{pos=p},stopDrag:vi.fn()}
    act(()=>{handle.onDragStart({target});handle.onDragMove({target})})
    fireEvent.keyDown(window,{key:'Escape'})
    act(()=>handle.onDragEnd({target}))
    expect(pos).toEqual({x:40,y:100})
    expect(onMove).not.toHaveBeenCalled()
    expect(container.querySelector('[name="wire-device-magnet"]')).toBeNull()
  })
  it('chooses exactly one overlapping device on release, previews its identity and cancels without edits', () => {
    const onMove=vi.fn()
    const source={...mockDraft,symbols:[...mockDraft.symbols,{...mockDraft.symbols[0],id:'sym-0002'}],
      wirings:[{id:'w',points:[{x:40,y:100},{x:200,y:100}]}]}
    const before=structuredClone(source)
    const {container,rerender}=render(<PlanCanvas width={400} height={300} draft={source}
      selected={{kind:'wiring',id:'w'}} layers={{wirings:true,symbols:true}} onMoveWirePoint={onMove} />)
    const release=()=>{
      const handle=container.querySelector('[name="wiring-point-0"]').konvaProps
      let pos={x:100,y:100}
      const target={x:()=>pos.x,y:()=>pos.y,position:p=>{pos=p}}
      act(()=>{handle.onDragStart({target});handle.onDragMove({target});handle.onDragEnd({target})})
    }
    release()
    expect(onMove).not.toHaveBeenCalled()
    expect(screen.getByRole('group',{name:'Choose connection target'})).toBeTruthy()
    const choice=screen.getByRole('button',{name:'sym-0002 · design anchor'})
    fireEvent.focus(choice)
    expect(container.querySelector('[name="wire-target-label"]').textContent).toContain('sym-0002')
    fireEvent.click(choice)
    expect(onMove).toHaveBeenCalledExactlyOnceWith('w',0,{x:100,y:100},expect.objectContaining({symbolId:'sym-0002',terminalId:'design-anchor'}))
    expect(source).toEqual(before)
    onMove.mockClear()
    release()
    fireEvent.keyDown(window,{key:'Escape'})
    expect(screen.queryByRole('group',{name:'Choose connection target'})).toBeNull()
    expect(onMove).not.toHaveBeenCalled()
    release()
    // A changed document invalidates the pending chooser instead of committing a stale target.
    rerender(<PlanCanvas width={400} height={300} draft={{...source,symbols:source.symbols.slice(0,1)}}
      selected={{kind:'wiring',id:'w'}} layers={{wirings:true,symbols:true}} onMoveWirePoint={onMove} />)
    expect(screen.queryByRole('group',{name:'Choose connection target'})).toBeNull()
  })
  it('keeps a top wall-drawing hit surface over devices and existing walls without double dispatch', () => {
    const onAddWall=vi.fn()
    const {container,rerender}=render(<PlanCanvas width={400} height={300}
      draft={mockDraft} tool="draw" onAddWall={onAddWall} />)
    const hit=container.querySelector('[name="wall-draw-hit"]')
    expect(hit.getAttribute('width')).toBe('400')
    expect(hit.getAttribute('height')).toBe('300')
    expect(hit.getAttribute('fill')).toBe('rgba(0,0,0,0.001)')
    expect(hit.onclick).toBeNull() // one dispatch through Stage, not Rect + Stage
    const stage=container.querySelector('[data-konva="Stage"]')
    let point={x:50,y:50}
    const realStage={getPointerPosition:()=>point,getAbsoluteTransform:()=>({copy:()=>({invert:()=>({point:p=>p})})})}
    for (const next of [{x:50,y:50},{x:250,y:50},{x:250,y:150}]) {
      point=next
      act(()=>stage.konvaProps.onClick({target:{getStage:()=>realStage}}))
    }
    // Joining an existing corner ends the chain, matching the reference.
    expect(onAddWall).toHaveBeenCalledTimes(1)
    rerender(<PlanCanvas width={400} height={300} draft={mockDraft} tool="move" />)
    expect(container.querySelector('[name="wall-draw-hit"]')).toBeNull()
  })
  it('puts the ruler from the first click to the second one and leaves it there, also when someone drags', () => {
    const drawing = { width: 400, height: 300 }
    const { container } = render(<PlanCanvas width={400} height={300} draft={mockDraft} image={drawing} tool="ruler"/>)
    const stage = container.querySelector('[data-konva="Stage"]')
    let point
    const target = { getStage: () => ({ getPointerPosition: () => point, getAbsoluteTransform: () => ({ copy: () => ({ invert: () => ({ point: p => p }) }) }) }) }
    const go = (what, x, y) => { point = { x, y }; act(() => stage.konvaProps[what]({ target, evt: { button: 0 } })) }
    const click = (x, y) => { go('onMouseMove', x, y); go('onMouseDown', x, y); go('onMouseUp', x, y); go('onClick', x, y) }
    const ends = () => [...container.querySelectorAll('[data-konva="Circle"]')].map(circle => circle.konvaProps).filter(circle => circle.onDragMove).map(({ x, y }) => [x, y])
    const letsClicksThrough = () => [...container.querySelectorAll('[data-konva="Group"]')].some(group => group.konvaProps.listening === false && group.contains(container.querySelector('[data-konva="Circle"]')))
    click(53, 47)
    go('onMouseMove', 200, 180)
    expect(ends()).toEqual([[50, 50], [200, 180]])
    expect(letsClicksThrough()).toBe(true) // The end under the pointer must not catch the second click.
    click(247, 53)
    go('onMouseMove', 90, 200)
    expect(ends()).toEqual([[50, 50], [250, 50]])
    expect(letsClicksThrough()).toBe(false)

    go('onMouseDown', 300, 100); go('onMouseMove', 300, 150); go('onMouseMove', 300, 220); go('onMouseUp', 300, 220); go('onClick', 300, 220)
    go('onMouseMove', 20, 20)
    expect(ends()).toEqual([[300, 100], [300, 220]])
  })
  it('renders observed wiring in an independent source-pixel layer, hides removals, and obeys visibility', () => {
    const wires = [
      { id: 'manual-wiring-0001', disposition: 'unresolved', points: [{ x: 10, y: 20 }, { x: 50, y: 30 }] },
      { id: 'manual-wiring-0002', disposition: 'rejected', points: [{ x: 20, y: 20 }, { x: 30, y: 30 }] },
    ]
    const { container, rerender } = render(<PlanCanvas width={400} height={300}
      draft={{ ...mockDraft, wirings: wires }} layers={{ wirings: true }} />)
    const line = container.querySelector('[name="observed-wiring-manual-wiring-0001"]')
    expect(line.getAttribute('points')).toBe('10,20,50,30')
    expect(line.getAttribute('stroke')).toBe('#8a5a00')
    expect(container.querySelector('[name="observed-wiring-manual-wiring-0002"]')).toBeNull()
    rerender(<PlanCanvas width={400} height={300} draft={{ ...mockDraft, wirings: wires }} layers={{ wirings: false }} />)
    expect(container.querySelector('[name="observed-wiring-manual-wiring-0001"]')).toBeNull()
  })

  it('shares wiring colors across sources and previews the chosen ceiling or underground design', () => {
    const wires = ['manual-wiring-0001', 'generated'].map((id, i) => ({ id,
      origin: i ? 'generated' : undefined, installation_method: 'concealed_in_ceiling', line_style: 'solid',
      points: [{ x: 10, y: 20 }, { x: 50, y: 30 }] }))
    const { container, rerender } = render(<PlanCanvas width={400} height={300}
      draft={{ ...mockDraft, wirings: wires }} layers={{ wirings: true }} tool="wire" drawingWireMethod="concealed_in_ceiling" />)
    for (const wire of wires) expect(container.querySelector(`[name="observed-wiring-${wire.id}"]`).getAttribute('stroke')).toBe('#f05a28')
    const stage = container.querySelector('[data-konva="Stage"]')
    const realStage = { getPointerPosition: () => ({ x: 150, y: 150 }),
      getAbsoluteTransform: () => ({ copy: () => ({ invert: () => ({ point: p => p }) }) }) }
    act(() => stage.konvaProps.onClick({ target: { getStage: () => realStage } }))
    expect(container.querySelector('[name="wiring-draw-preview"]').getAttribute('stroke')).toBe('#f05a28')
    rerender(<PlanCanvas width={400} height={300} draft={{ ...mockDraft, wirings: wires }}
      layers={{ wirings: true }} tool="wire" drawingWireMethod="concealed_under_floor" />)
    expect(container.querySelector('[name="wiring-draw-preview"]').getAttribute('stroke')).toBe('#2563eb')
    expect(container.querySelector('[name="wiring-draw-preview"]').getAttribute('dash')).toBeTruthy()
  })

  it('moves named devices in source coordinates, clamps bounds and hides rejected devices', () => {
    const onUpdateSymbol = vi.fn()
    const draft = { ...mockDraft, symbols: [...mockDraft.symbols, { id: 'sym-0002', disposition: 'rejected', center: { x: 10, y: 10 } }] }
    const { container, rerender } = render(<PlanCanvas width={400} height={300} draft={draft} tool="select"
      layers={{ walls: false, rooms: false, symbols: true, source: false }} onUpdateSymbol={onUpdateSymbol}
      presentations={{ 'sym-0001': { label: 'Reviewed troffer light', family: 'troffer', mapped: true } }} />)
    expect(screen.getByText('Reviewed troffer light')).toBeTruthy()
    const group = container.querySelector('[data-name="device-sym-0001"]')
    expect(group.konvaProps.draggable).toBe(true)
    expect(container.querySelector('[data-name="device-sym-0002"]')).toBeNull()
    const target = { x: () => 500, y: () => -20, position: vi.fn() }
    group.konvaProps.onDragEnd({ target })
    expect(onUpdateSymbol).toHaveBeenCalledWith(expect.objectContaining({ id: 'sym-0001', center: { x: 400, y: 0 } }), null)
    expect(draft.symbols[0].center).toEqual({ x: 100, y: 100 })
    rerender(<PlanCanvas width={400} height={300} draft={draft} tool="pan" layers={{ symbols: true }} onUpdateSymbol={onUpdateSymbol} />)
    expect(container.querySelector('[data-name="device-sym-0001"]').konvaProps.draggable).toBe(false)
    expect(container.querySelector('[data-konva="Stage"]').konvaProps.draggable).toBe(true)
  })

  it('removes a selected device via keyboard without stealing Delete from coordinate input', () => {
    const onDeleteSymbol = vi.fn()
    render(<><input aria-label="coordinate" /><PlanCanvas width={400} height={300} draft={mockDraft}
      selected={{ kind: 'symbol', id: 'sym-0001' }} tool="select" onDeleteSymbol={onDeleteSymbol} layers={{ symbols: true }} /></>)
    fireEvent.keyDown(screen.getByLabelText('coordinate'), { key: 'Delete' })
    expect(onDeleteSymbol).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Delete' })
    expect(onDeleteSymbol).toHaveBeenCalledWith('sym-0001')
  })

  it('renders canvas with viewport zoom controls and light-grid container', () => {
    render(
      <PlanCanvas
        width={400}
        height={300}
        draft={mockDraft}
        selected={null}
        onSelect={vi.fn()}
        layers={{ source: true, walls: true, rooms: false, symbols: false }}
        tool="move"
      />,
    )

    for (const name of ['Zoom in', 'Zoom out', 'Fit the drawing']) expect(screen.getByRole('button', { name })).toBeTruthy()
    // How to edit is in the plan's menu, not over the drawing.
    expect(screen.queryByText(/screen-space strokes/)).toBeNull()
  })

  it('uses thin editing centerlines independent of source thickness, with optional footprints',()=>{
    const draft={...mockDraft,walls:[{...mockDraft.walls[0],estimated_thickness_pixels:80}]}
    const before=structuredClone(draft)
    const {container,rerender}=render(<PlanCanvas width={400} height={300} draft={draft}
      layers={{walls:true}} tool="move" selected={{kind:'wall',id:'wall-0001'}} />)
    const line=container.querySelector('[name="wall-centerline-wall-0001"]')
    // Selected: 7 screen pixels wide, never the 80 pixels of the wall itself.
    expect(line.konvaProps.strokeWidth).toBe(7)
    expect(line.konvaProps.hitStrokeWidth).toBeGreaterThan(line.konvaProps.strokeWidth)
    expect(container.querySelector('[data-konva="Line"][closed]')).toBeNull()
    expect(container.querySelectorAll('[data-konva="Circle"]').length).toBeGreaterThanOrEqual(2)
    rerender(<PlanCanvas width={400} height={300} draft={draft} layers={{walls:true}}
      tool="select" selected={{kind:'wall',id:'wall-0001'}} />)
    expect(container.querySelectorAll('[data-konva="Circle"]').length).toBeGreaterThanOrEqual(2)
    expect([...container.querySelectorAll('[data-konva="Circle"]')].every(n=>!n.konvaProps.draggable)).toBe(true)
    rerender(<PlanCanvas width={400} height={300} draft={draft} layers={{walls:true,wallFootprints:true}} />)
    expect(container.querySelector('[name="wall-centerline-wall-0001"]').konvaProps.stroke).toBe('#0f172a')
    expect([...container.querySelectorAll('[data-konva="Line"]')].some(n=>n.konvaProps.closed&&n.konvaProps.fill)).toBe(true)
    expect(draft).toEqual(before)
  })

  it('shows wall descriptions only for a clicked selection, never for tool mode or hover', () => {
    const draft={...mockDraft,walls:mockDraft.walls.map(wall=>({...wall,disposition:'accepted'}))}
    const before=structuredClone(draft),onSelect=vi.fn()
    const props={width:400,height:300,draft,layers:{walls:true,dimensions:true},onSelect}
    const {container,rerender}=render(<PlanCanvas {...props} tool="move" />)
    const descriptions=()=>container.querySelectorAll('[name^="wall-description-"]')
    for(const tool of ['select','move','draw','delete']) {
      rerender(<PlanCanvas {...props} tool={tool} />)
      expect(descriptions()).toHaveLength(0)
      expect(container.querySelectorAll('[name^="wall-centerline-"]')).toHaveLength(2)
    }
    rerender(<PlanCanvas {...props} tool="move" />)
    const wallGroup=container.querySelector('[name="wall-centerline-wall-0001"]').parentElement
    act(()=>wallGroup.konvaProps.onMouseEnter())
    expect(descriptions()).toHaveLength(0)
    const click={cancelBubble:false}
    act(()=>wallGroup.konvaProps.onClick(click))
    expect(onSelect).toHaveBeenCalledWith({kind:'wall',id:'wall-0001'},click)
    rerender(<PlanCanvas {...props} tool="move" selected={{kind:'wall',id:'wall-0001'}} />)
    expect(descriptions()).toHaveLength(1)
    expect(descriptions()[0].textContent).toBe('200 px (unscaled)')
    expect(descriptions()[0].textContent).not.toMatch(/centerline/)
    rerender(<PlanCanvas {...props} tool="move" selected={{kind:'wall',id:'wall-0002'}} />)
    expect(descriptions()).toHaveLength(1)
    expect(descriptions()[0].getAttribute('name')).toBe('wall-description-wall-0002')
    rerender(<PlanCanvas {...props} tool="move" selected={null} />)
    expect(descriptions()).toHaveLength(0)
    expect(draft).toEqual(before)
  })

  it('says what to do next while drawing walls, and stops on request', () => {
    const change = vi.fn()
    render(
      <PlanCanvas
        width={400}
        height={300}
        draft={mockDraft}
        selected={null}
        onSelect={vi.fn()}
        layers={{ source: true, walls: true, rooms: false, symbols: false }}
        tool="draw"
        onToolChange={change}
      />,
    )

    expect(screen.getByText('Click where the wall starts.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(change).toHaveBeenCalledExactlyOnceWith('select')
  })

  it('handles Delete key to trigger onDeleteWall for selected wall', () => {
    const onDeleteWall = vi.fn()
    render(
      <PlanCanvas
        width={400}
        height={300}
        draft={mockDraft}
        selected={{ kind: 'wall', id: 'wall-0001' }}
        onSelect={vi.fn()}
        onDeleteWall={onDeleteWall}
        layers={{ source: true, walls: true, rooms: false, symbols: false }}
        tool="move"
      />,
    )

    fireEvent.keyDown(window, { key: 'Delete' })
    expect(onDeleteWall).toHaveBeenCalledWith('wall-0001')
  })

  it('handles Escape key to return to the select tool', () => {
    const onToolChange = vi.fn()
    render(
      <PlanCanvas
        width={400}
        height={300}
        draft={mockDraft}
        selected={null}
        onSelect={vi.fn()}
        onToolChange={onToolChange}
        layers={{ source: true, walls: true, rooms: false, symbols: false }}
        tool="draw"
      />,
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onToolChange).toHaveBeenCalledWith('select')
  })
  it('does not commit a wall after a pointer drag, and Escape also cancels from an input',()=>{
    const add=vi.fn(),change=vi.fn()
    const {container}=render(<><input aria-label="drawing length"/><PlanCanvas width={400} height={300}
      draft={{walls:[],symbols:[],rooms:[],wirings:[]}} tool="draw" onAddWall={add} onToolChange={change}/></>)
    let point={x:30,y:30}
    const model={getPointerPosition:()=>point,getAbsoluteTransform:()=>({copy:()=>({invert:()=>({point:p=>p})})})}
    const event={target:{getStage:()=>model}},stage=container.querySelector('[data-konva="Stage"]')
    act(()=>stage.konvaProps.onClick(event))
    act(()=>stage.konvaProps.onMouseDown(event))
    point={x:200,y:30}
    act(()=>{stage.konvaProps.onMouseMove(event);stage.konvaProps.onMouseUp(event);stage.konvaProps.onClick(event)})
    expect(add).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByLabelText('drawing length'),{key:'Escape'})
    expect(change).toHaveBeenCalledWith('select')
  })

  describe('when a dialog is open on top', () => {
    function Help() {
      const [open, setOpen] = useState(false)
      return <><button onClick={() => setOpen(true)}>Help</button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogTitle>Keyboard shortcuts</DialogTitle><DialogDescription>The keys of the plan</DialogDescription></DialogContent></Dialog></>
    }
    const show = props => render(<><PlanCanvas width={400} height={300} image={{}} draft={mockDraft} {...props}/><Help/></>).container
    // Each key goes where the keyboard is: first into the dialog, then to the plan.
    function closeDialog() {
      fireEvent.click(screen.getByRole('button', { name: 'Help' }))
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
      fireEvent.keyDown(document.activeElement, { key: 'Escape' })
      expect(screen.queryByRole('dialog')).toBeNull()
    }
    const escape = container => fireEvent.keyDown(container.querySelector('[data-plan]'), { key: 'Escape' })

    it.each(['place-device', 'draw', 'wire', 'opening', 'room', 'region', 'ruler', 'furniture', 'move'])('Escape closes only the dialog, and the next one ends the tool "%s"', tool => {
      const change = vi.fn(), container = show({ tool, selected: { kind: 'symbol', id: 'sym-0001' }, onToolChange: change })
      closeDialog(); expect(change).not.toHaveBeenCalled()
      escape(container); expect(change).toHaveBeenCalledExactlyOnceWith('select')
    })
    it('Escape closes only the dialog, and the next one clears the selection', () => {
      const select = vi.fn(), container = show({ tool: 'select', selected: { kind: 'symbol', id: 'sym-0001' }, onSelect: select })
      closeDialog(); expect(select).not.toHaveBeenCalled()
      escape(container); expect(select).toHaveBeenCalledExactlyOnceWith(null)
    })
    it('Escape closes only the dialog, and the next one finishes the wire that was begun', () => {
      const add = vi.fn(), change = vi.fn(), container = show({ tool: 'wire', draft: { ...mockDraft, symbols: [], wirings: [] }, onAddWire: add, onToolChange: change })
      let point
      const stage = { getPointerPosition: () => point, getAbsoluteTransform: () => ({ copy: () => ({ invert: () => ({ point: p => p }) }) }) }
      for (point of [{ x: 20, y: 20 }, { x: 80, y: 20 }]) act(() => container.querySelector('[data-konva="Stage"]').konvaProps.onClick({ target: { getStage: () => stage } }))
      closeDialog(); expect(add).not.toHaveBeenCalled(); expect(container.querySelector('[name="wire-committed-preview"]')).toBeTruthy()
      escape(container); expect(add.mock.calls[0][0]).toEqual([{ x: 20, y: 20 }, { x: 80, y: 20 }]); expect(change).toHaveBeenCalledExactlyOnceWith('select')
    })
    it('Escape closes only the dialog, and the next one the question where a wire ends', () => {
      const draft = { ...mockDraft, symbols: [...mockDraft.symbols, { ...mockDraft.symbols[0], id: 'sym-0002' }], wirings: [{ id: 'w', points: [{ x: 40, y: 100 }, { x: 200, y: 100 }] }] }
      const container = show({ draft, selected: { kind: 'wiring', id: 'w' }, layers: { wirings: true, symbols: true }, onMoveWirePoint: vi.fn() }), handle = container.querySelector('[name="wiring-point-0"]').konvaProps
      const target = { x: () => 100, y: () => 100, position: () => {} }, asked = () => screen.queryByRole('group', { name: 'Choose connection target' })
      act(() => { handle.onDragStart({ target }); handle.onDragMove({ target }); handle.onDragEnd({ target }) })
      closeDialog(); expect(asked()).toBeTruthy()
      escape(container); expect(asked()).toBeNull()
    })
  })
})
