/* @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Ray, Vector3 } from 'three'
import { DeviceMesh } from './DeviceMesh.jsx'
const state=vi.hoisted(()=>({refs:[],cleanup:[],invalidate:vi.fn(),gl:{domElement:{style:{}}}}))
vi.mock('react',async load=>({...await load(),useMemo:fn=>fn(),useState:value=>[value,vi.fn()],useRef:value=>{
  const ref={current:value};state.refs.push(ref);return ref
},useEffect:fn=>state.cleanup.push(fn())}))
vi.mock('@react-three/fiber',()=>({useThree:()=>({invalidate:state.invalidate,gl:state.gl})}))
beforeEach(()=>{state.refs=[];state.cleanup=[];state.invalidate.mockReset();state.gl.domElement.style={}})
afterEach(()=>{for(const cleanup of state.cleanup)cleanup?.()})
const scene={width:10,depth:10,elevation:0,ceilingElevation:3,walls:[]}
const symbol={id:'s1',position:[2,0,3],classification:{name:'Unknown'}}
const target={setPointerCapture:vi.fn(),hasPointerCapture:()=>true,releasePointerCapture:vi.fn()}
const event=(x=2,z=3,screen=10)=>({button:0,pointerId:1,clientX:screen,clientY:screen,
  ray:new Ray(new Vector3(x,10,z),new Vector3(0,-1,0)),target,stopPropagation:vi.fn(),delta:0})
function mesh(props={}) {
  const tree=DeviceMesh({symbol,scene,...props})
  state.refs[0].current={position:new Vector3(...tree.props.position)}
  return tree.props
}

it('only selects a device, on the click, where devices cannot be moved',()=>{
  const select=vi.fn(),move=vi.fn(),dragging=vi.fn(),props=mesh({onSelect:select,onDraggingChange:dragging})
  const click=event()
  props.onPointerDown(click);props.onPointerMove(event(4,5,30));props.onPointerUp(event(4,5,30))
  expect(select).not.toHaveBeenCalled();expect(move).not.toHaveBeenCalled();expect(dragging).not.toHaveBeenCalled()
  props.onClick(click);expect(select).toHaveBeenCalledExactlyOnceWith('s1',click)
})

it('moves any device that is dragged, selected or not, and keeps it when the button is let go',()=>{
  for(const selected of [true,false]) {
    const move=vi.fn(),dragging=vi.fn();state.refs=[]
    const props=mesh({selected,onSelect:vi.fn(),onMove:move,onDraggingChange:dragging})
    props.onPointerOver(event());expect(state.gl.domElement.style.cursor).toBe('grab')
    props.onPointerDown(event());props.onPointerMove(event(4,5,30))
    expect(state.gl.domElement.style.cursor).toBe('grabbing')
    props.onPointerUp(event(4,5,30))
    expect(dragging.mock.calls.map(c=>c[0])).toEqual([true,false])
    expect(move).toHaveBeenCalledExactlyOnceWith('s1',{x:4,y:5})
    expect(symbol.position).toEqual([2,0,3])
    props.onPointerOut();expect(state.gl.domElement.style.cursor).toBe('')
  }
})

it.each(['Escape','blur','cancel'])('puts the device back on %s',kind=>{
  const move=vi.fn(),props=mesh({selected:true,onMove:move,onDraggingChange:vi.fn()})
  props.onPointerDown(event());props.onPointerMove(event(4,5,30))
  if(kind==='Escape')window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
  else if(kind==='blur')window.dispatchEvent(new Event('blur'))
  else props.onPointerCancel(event(4,5,30))
  props.onPointerUp(event(4,5,30))
  expect(move).not.toHaveBeenCalled()
})

it('leaves a device alone after a small shake, a Shift-drag or a drag with another button',()=>{
  const move=vi.fn(),props=mesh({onMove:move})
  props.onPointerDown(event());props.onPointerMove(event(4,5,12));props.onPointerUp(event(4,5,12))
  props.onPointerDown({...event(),shiftKey:true});props.onPointerMove(event(4,5,30));props.onPointerUp(event(4,5,30))
  props.onPointerDown({...event(),button:2});props.onPointerMove(event(4,5,30));props.onPointerUp(event(4,5,30))
  expect(move).not.toHaveBeenCalled()
})

it('marks a device that is too small to see, and says which one waits for an answer',()=>{
  const signOf=props=>{state.refs=[];return DeviceMesh({symbol,scene,...props}).props.children[1]}
  expect(signOf({})).toBeNull()
  expect(signOf({sign:'plain'}).props).toMatchObject({state:'plain'})
  expect(signOf({sign:'plain',selected:true}).props).toMatchObject({state:'selected'})
  expect(signOf({sign:'ask',selected:true}).props).toMatchObject({state:'ask'})
})

it('says where a press starts and when the right button is let go, and leaves the turn to the camera',()=>{
  const press=vi.fn(),menu=vi.fn(),dragging=vi.fn(),props=mesh({onSelect:vi.fn(),onPress:press,onMenu:menu,onDraggingChange:dragging}),left=event(),right={...event(),button:2}
  props.onPointerDown(left);props.onPointerUp(left)
  expect(press).toHaveBeenCalledExactlyOnceWith('s1',left);expect(menu).not.toHaveBeenCalled()
  expect(left.stopPropagation).not.toHaveBeenCalled();expect(dragging).not.toHaveBeenCalled()
  props.onPointerDown(right);props.onPointerUp(right)
  expect(menu).toHaveBeenCalledExactlyOnceWith('s1',right)
})
