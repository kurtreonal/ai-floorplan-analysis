import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MOUSE, TOUCH, Raycaster, Spherical, Vector2, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { arc, fitDistance } from './cameraFit.js'
import { advanceCameraMovement, isMovementKey, turnSpectatorCamera } from './cameraMovement.js'

// Where the camera stands to see the whole plan: in front of it, a little to the right and above.
const OVERVIEW = [.5, .82, 1], ABOVE = [0, 1, .0001]
const WHEEL_REST = 90 // milliseconds between two looks at what is under the pointer, while the wheel turns
const smooth = t => t < .5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2
const shown = object => { for (let part=object; part; part=part.parent) if (part.visible===false) return false; return object.material?.visible!==false }
const still = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

/** `box` is what the overview and the top view show; `target` and `extent` set the controls up. With
 *  `lookAround` off, the right mouse button moves the picture instead of turning the head. `onAngle`
 *  hears 'top' or 'side' when the camera comes to rest. With `closeUp`, the wheel goes to what is under the
 *  pointer, turning goes round what is in the middle of the picture, both get slower near a thing, and the
 *  camera stops in front of it. `unit` is one meter. */
export const ViewerCameraControls = forwardRef(function ViewerCameraControls(
  { onReady, onAngle, target, extent, box = null, enabled = true, panMode = false, freeFly = true, leftOrbit = true, lookAround = true, closeUp = false, unit = 1 },
  ref,
) {
  const { camera, gl, invalidate, scene } = useThree()
  const domElement = gl.domElement
  const controlsRef = useRef(null)
  const before = useRef(null) // where the camera was before it went to a device
  const transition = useRef(null), angleHeard = useRef(onAngle)
  useEffect(() => { angleHeard.current = onAngle }, [onAngle])
  const rest = useCallback(() => {
    if (controlsRef.current) angleHeard.current?.(controlsRef.current.getPolarAngle() < .05 ? 'top' : 'side')
  }, [])
  const endTransition = useCallback(() => { const over = transition.current; transition.current = null; over?.done() }, [])
  const flight = useRef({ keys: new Set(), velocity: new Vector3(), sprint: false })
  const stop = useCallback(() => {
    flight.current.keys.clear()
    flight.current.velocity.set(0,0,0)
    flight.current.sprint = false
  }, [])
  const [targetX, targetY, targetZ] = target || [0, 0, 0]
  /** Resolves when the camera has arrived, or when something else took over. */
  const moveTo = useCallback((destination,lookAt,duration=.4,{round=false,turn,ease}={}) => new Promise(done => {
    const controls=controlsRef.current
    if (!controls) return done()
    stop(); endTransition()
    const from=camera.position.clone(),to=new Vector3(...destination),fromTarget=controls.target.clone(),toTarget=new Vector3(...lookAt)
    transition.current={from,to,fromTarget,toTarget,started:null,done,ease,duration:still() ? 0 : duration,
      path:round ? arc(from.clone().sub(fromTarget),to.clone().sub(toTarget),turn) : null}
    invalidate()
  }),[camera,invalidate,stop,endTransition])
  const [boxX,boxY,boxZ]=box?.target || [0,0,0],boxWidth=box?.width,boxHeight=box?.height,boxDepth=box?.depth
  const seeBox = useCallback((direction,duration,{target:middle,width,height,depth}={target:[boxX,boxY,boxZ],width:boxWidth,height:boxHeight,depth:boxDepth}) => {
    const distance=fitDistance({width,height,depth},direction,camera)/Math.hypot(...direction)
    return moveTo(middle.map((value,axis)=>value+direction[axis]*distance),middle,duration,{round:true})
  },[camera,moveTo,boxX,boxY,boxZ,boxWidth,boxHeight,boxDepth])
  const fit = useCallback(()=>{
    before.current=null
    const distance=(extent || 20)*Math.max(1,1/(camera.aspect || 1))
    return moveTo([targetX+distance,targetY+distance*.85,targetZ+distance],[targetX,targetY,targetZ])
  },[camera,extent,moveTo,targetX,targetY,targetZ])

  useImperativeHandle(ref, () => ({
    fit, isometric:fit,
    overview: (duration=.6) => { before.current=null; return seeBox(OVERVIEW,duration) },
    look: (place,direction,duration=.6) => { before.current=null; return seeBox(direction,duration,place) },
    /** Flies to a place in front of one thing. `back` flies to where the camera was before the first visit. */
    visit(eye,lookAt,duration=1) {
      const controls=controlsRef.current,way=transition.current
      if (!controls) return
      before.current ??= {eye:(way ? way.to : camera.position).toArray(),lookAt:(way ? way.toTarget : controls.target).toArray()}
      return moveTo(eye,lookAt,duration,{round:true,ease:smooth})
    },
    back(duration=.9) {
      const place=before.current
      before.current=null
      if (!place) return false
      moveTo(place.eye,place.lookAt,duration,{round:true,ease:smooth})
      return true
    },
    /** Goes nearer to one point from the side the camera is on now. */
    near(point,distance) {
      const controls=controlsRef.current
      if (!controls) return
      before.current=null
      const offset=controls.getPolarAngle()<.2 ? new Vector3(...OVERVIEW) : camera.position.clone().sub(controls.target)
      moveTo(offset.setLength(distance).add(new Vector3(...point)).toArray(),point,.6,{round:true})
    },
    /** Turns around what the camera looks at, and up or down. A second step goes on from the end of the first. */
    turn(angle,rise=0) {
      const controls=controlsRef.current
      if (!controls) return
      const first=transition.current?.turning ? transition.current : null,target=(first ? first.toTarget : controls.target).clone()
      const now=new Spherical().setFromVector3(camera.position.clone().sub(controls.target)),goal=new Spherical().setFromVector3((first ? first.to : camera.position).clone().sub(target))
      const left=goal.theta-now.theta,way=left-Math.round(left/(2*Math.PI))*2*Math.PI+angle
      goal.theta+=angle;goal.phi=Math.min(controls.maxPolarAngle,Math.max(.0001,goal.phi-rise))
      moveTo(new Vector3().setFromSpherical(goal).add(target).toArray(),target.toArray(),.3,{round:true,turn:way})
      if (transition.current) transition.current.turning=true
    },
    zoom(factor) {
      const controls=controlsRef.current
      if (!controls) return
      const goal=transition.current?.zoomed ?? camera.position.distanceTo(controls.target)
      const distance=Math.min(controls.maxDistance,Math.max(controls.minDistance,goal/factor))
      moveTo(camera.position.clone().sub(controls.target).setLength(distance).add(controls.target).toArray(),controls.target.toArray(),.16)
      if (transition.current) transition.current.zoomed=distance
    },
    benchmarkOrbit(angle) {
      if(!import.meta.env.DEV || !controlsRef.current)return
      transition.current=null
      camera.position.set(targetX+Math.cos(angle)*(extent||20),targetY+(extent||20)*.8,targetZ+Math.sin(angle)*(extent||20))
      controlsRef.current.target.set(targetX,targetY,targetZ);controlsRef.current.update();invalidate()
    },
    focus(point,closeUpDistance,approach) { if(point){const distance=Number.isFinite(closeUpDistance)&&closeUpDistance>0?closeUpDistance:(extent||20)*.25;const direction=Array.isArray(approach)&&approach.length===3&&approach.every(Number.isFinite)?approach:[1,.8,1];moveTo(point.map((value,index)=>value+distance*direction[index]),point,1)} },
    reset() {
      before.current=null
      stop();endTransition()
      controlsRef.current?.reset();controlsRef.current?.update();invalidate()
    },
    top(duration=.4) {
      before.current=null
      if (boxWidth) return seeBox(ABOVE,duration)
      stop()
      const controls = controlsRef.current
      if (!controls) return
      moveTo([targetX,targetY+(extent||20)*1.6,targetZ+.001],[targetX,targetY,targetZ])
    },
    front() {
      stop()
      const controls = controlsRef.current
      if (!controls) return
      moveTo([targetX,targetY,targetZ+(extent||20)*1.6],[targetX,targetY,targetZ])
    },
  }), [extent, stop,fit,moveTo,seeBox,endTransition,boxWidth,targetX,targetY,targetZ,invalidate,camera])

  useEffect(() => {
    const controls = new OrbitControls(camera, domElement)
    controls.enableRotate = true
    controls.enablePan = true
    controls.enableZoom = true
    controls.minDistance = 0.1
    controls.maxDistance = (extent || 20) * 8
    controls.target.set(targetX, targetY, targetZ)
    controls.update()
    controls.saveState()
    controls.addEventListener('change', invalidate)
    const interrupt=endTransition
    controls.addEventListener('start',interrupt)
    controls.addEventListener('end',rest)
    controlsRef.current = controls
    onReady?.(true)

    return () => {
      onReady?.(false)
      controls.removeEventListener('change', invalidate)
      controls.removeEventListener('start',interrupt)
      controls.removeEventListener('end',rest)
      endTransition()
      controls.dispose()
      controlsRef.current = null
    }
  }, [camera, domElement, invalidate, onReady, targetX, targetY, targetZ, extent, endTransition, rest])

  useEffect(() => {
    if (!controlsRef.current) return
    controlsRef.current.enabled = enabled
    controlsRef.current.enableRotate = true
    controlsRef.current.zoomToCursor = closeUp
    controlsRef.current.minDistance = closeUp ? .2 * unit : .1
    controlsRef.current.mouseButtons.LEFT = panMode ? MOUSE.PAN : leftOrbit ? MOUSE.ROTATE : null
    controlsRef.current.mouseButtons.MIDDLE = freeFly && leftOrbit ? MOUSE.PAN : MOUSE.ROTATE
    controlsRef.current.mouseButtons.RIGHT = MOUSE.PAN
    controlsRef.current.touches.ONE = leftOrbit ? TOUCH.ROTATE : null
    controlsRef.current.touches.TWO = leftOrbit ? TOUCH.DOLLY_PAN : TOUCH.DOLLY_ROTATE
    stop()
  }, [enabled, panMode, freeFly, leftOrbit, closeUp, unit, targetX, targetY, targetZ, extent, stop])

  // The controls turn, slide and zoom around one point. This puts it, straight ahead, as deep as what is really
  // there, so the picture does not jump, a near device moves slowly, and the wheel stops in front of it.
  useEffect(() => {
    if (!closeUp || !scene) return
    const ray=new Raycaster(),ahead=new Vector3()
    let looked=0
    const aim = (x,y) => {
      const controls=controlsRef.current
      if (!controls || !enabled) return
      endTransition()
      ray.setFromCamera(new Vector2(x,y),camera)
      const hit=ray.intersectObjects(scene.children,true).find(({object})=>object.isMesh && shown(object))
      camera.getWorldDirection(ahead)
      const deep=hit ? hit.point.sub(camera.position).dot(ahead) : camera.position.distanceTo(controls.target)
      const depth=Math.min(controls.maxDistance,Math.max(controls.minDistance,deep))
      controls.target.copy(camera.position).addScaledVector(ahead,depth)
      controls.rotateSpeed=Math.min(1,Math.max(.35,depth/(3*unit)))
    }
    const at = event => { const edge=domElement.getBoundingClientRect(); return [(event.clientX-edge.left)/edge.width*2-1,1-(event.clientY-edge.top)/edge.height*2] }
    const down = event => { if (event.button===2) aim(...at(event)); else if (event.button===0) aim(0,0) }
    const wheel = event => { const now=performance.now(); if (now-looked>WHEEL_REST) { looked=now; aim(...at(event)) } }
    domElement.addEventListener('pointerdown',down,true)
    domElement.addEventListener('wheel',wheel,{capture:true,passive:true})
    return () => { domElement.removeEventListener('pointerdown',down,true); domElement.removeEventListener('wheel',wheel,true) }
  }, [camera, scene, domElement, enabled, closeUp, unit, endTransition])

  useFrame((_, delta) => {
    const animation=transition.current
    if (animation && controlsRef.current) {
      // By the clock, so a slow computer shows fewer steps instead of a slower glide.
      const now=performance.now();animation.started??=now
      const t=animation.duration ? Math.min(1,(now-animation.started)/1000/animation.duration) : 1
      const eased=animation.ease ? animation.ease(t) : 1-Math.pow(1-t,3)
      controlsRef.current.target.lerpVectors(animation.fromTarget,animation.toTarget,eased)
      if(animation.path)camera.position.copy(animation.path(eased)).add(controlsRef.current.target)
      else camera.position.lerpVectors(animation.from,animation.to,eased)
      controlsRef.current.update()
      if(t===1){camera.position.copy(animation.to);controlsRef.current.target.copy(animation.toTarget);rest();endTransition()}
      invalidate()
    }
    if (!enabled || !freeFly || !controlsRef.current) return
    const movement = advanceCameraMovement(flight.current.velocity, camera.quaternion,
      flight.current.keys, extent, delta, flight.current.sprint)
    flight.current.velocity.copy(movement.velocity)
    if (!movement.active && movement.displacement.lengthSq() < 1e-8) return
    camera.position.add(movement.displacement)
    controlsRef.current.target.add(movement.displacement)
    controlsRef.current.update()
    if (movement.active) invalidate()
  })

  useEffect(() => {
    const viewport = domElement.closest('[data-viewer-3d]') || domElement
    const move = event => {
      const controls = controlsRef.current
      if (!enabled || !freeFly || !controls || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey
        || event.target.closest?.('input,textarea,select,button,[contenteditable="true"]')
        || !viewport.contains(viewport.ownerDocument.activeElement)) return
      const key = event.key.toLowerCase()
      if (key === 'escape') { stop(); return }
      if (!isMovementKey(key) && key !== 'shift') return
      endTransition()
      event.preventDefault()
      if (isMovementKey(key)) flight.current.keys.add(key)
      flight.current.sprint = event.shiftKey || key === 'shift'
      invalidate()
    }
    const release = event => {
      if (!isMovementKey(event.key) && event.key.toLowerCase() !== 'shift') return
      if (!flight.current.keys.size && flight.current.velocity.lengthSq() === 0) return
      flight.current.keys.delete(event.key.toLowerCase())
      flight.current.sprint = event.shiftKey && event.key.toLowerCase() !== 'shift'
      invalidate()
    }
    const leave = event => {
      if (!viewport.contains(event.relatedTarget) || event.relatedTarget?.closest?.('input,textarea,select,button,[contenteditable="true"]')) stop()
    }
    const ownerWindow = viewport.ownerDocument.defaultView
    const visibility = () => { if (viewport.ownerDocument.hidden) stop() }
    viewport.addEventListener('keydown',move)
    viewport.addEventListener('focusout',leave)
    ownerWindow.addEventListener('keyup',release)
    ownerWindow.addEventListener('blur',stop)
    viewport.ownerDocument.addEventListener('visibilitychange',visibility)
    return () => {
      stop()
      viewport.removeEventListener('keydown',move)
      viewport.removeEventListener('focusout',leave)
      ownerWindow.removeEventListener('keyup',release)
      ownerWindow.removeEventListener('blur',stop)
      viewport.ownerDocument.removeEventListener('visibilitychange',visibility)
    }
  }, [domElement, enabled, freeFly, invalidate, stop, endTransition])

  useEffect(() => {
    let pointer = null
    const down = event => {
      if (!enabled || !freeFly || !lookAround || event.button !== 2) return
      endTransition()
      event.preventDefault(); event.stopImmediatePropagation()
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
      domElement.closest('[data-viewer-3d]')?.focus({ preventScroll: true })
      domElement.setPointerCapture?.(event.pointerId)
    }
    const look = event => {
      if (!pointer || event.pointerId !== pointer.id || !controlsRef.current) return
      event.preventDefault(); event.stopImmediatePropagation()
      turnSpectatorCamera(camera, controlsRef.current.target, event.clientX-pointer.x, event.clientY-pointer.y)
      pointer.x = event.clientX; pointer.y = event.clientY
      controlsRef.current.update(); invalidate()
    }
    const up = () => {
      const identity = pointer?.id
      pointer = null
      if (identity != null && domElement.hasPointerCapture?.(identity)) domElement.releasePointerCapture(identity)
    }
    const menu = event => { if (freeFly || !lookAround) event.preventDefault() }
    domElement.addEventListener('pointerdown',down,true)
    domElement.addEventListener('pointermove',look,true)
    domElement.addEventListener('pointerup',up,true)
    domElement.addEventListener('pointercancel',up,true)
    domElement.addEventListener('lostpointercapture',up)
    domElement.addEventListener('contextmenu',menu)
    domElement.ownerDocument.defaultView.addEventListener('blur',up)
    return () => {
      up()
      domElement.removeEventListener('pointerdown',down,true)
      domElement.removeEventListener('pointermove',look,true)
      domElement.removeEventListener('pointerup',up,true)
      domElement.removeEventListener('pointercancel',up,true)
      domElement.removeEventListener('lostpointercapture',up)
      domElement.removeEventListener('contextmenu',menu)
      domElement.ownerDocument.defaultView.removeEventListener('blur',up)
    }
  }, [camera, domElement, enabled, freeFly, lookAround, invalidate, endTransition])

  return null
})
