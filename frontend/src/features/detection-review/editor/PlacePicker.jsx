import { useLayoutEffect, useRef, useState } from 'react'
import { cn } from '../../../lib/utils.js'
import { clampDevicePoint } from '../devicePresentation.js'
import { SmallButton } from './CardParts.jsx'

const ZOOMS = [1, 1.5, 2, 3, 4.5, 7]
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** One place on a drawing, chosen with a click or with the arrow keys. `marks` are the devices to find the way by. */
export function PlacePicker({ title, image, width, height, marks = [], value, onChange, children }) {
  const [zoom, setZoom] = useState(0), box = useRef(null), paper = useRef(null), eye = useRef(null)
  const looked = value || marks[0], start = useRef(looked)
  const at = ({ x, y }) => ({ left: `${x / width * 100}%`, top: `${y / height * 100}%` })
  // Near the right edge a name stands to the left of its dot, so that it stays on the drawing.
  const edge = mark => mark.x > width * .65
  const named = mark => edge(mark) ? { right: `${100 - mark.x / width * 100}%`, top: at(mark).top } : at(mark)
  // Zooming keeps the chosen place, or what stood in the middle, in the middle.
  useLayoutEffect(() => {
    const frame = box.current, sheet = paper.current, middle = eye.current || start.current
    if (!middle) return
    frame.scrollLeft = middle.x / width * sheet.offsetWidth - frame.clientWidth / 2
    frame.scrollTop = middle.y / height * sheet.offsetHeight - frame.clientHeight / 2
  }, [zoom, width, height])
  function change(step) {
    const frame = box.current, sheet = paper.current
    eye.current = value || { x: (frame.scrollLeft + frame.clientWidth / 2) / sheet.offsetWidth * width, y: (frame.scrollTop + frame.clientHeight / 2) / sheet.offsetHeight * height }
    setZoom(zoom + step)
  }
  function pick(event) {
    const sheet = paper.current.getBoundingClientRect()
    if (!sheet.width || !sheet.height) return
    onChange(clampDevicePoint({ x: (event.clientX - sheet.left) / sheet.width * width, y: (event.clientY - sheet.top) / sheet.height * height }, width, height))
  }
  function press(event) {
    const way = STEP[event.key]
    if (!way) return
    event.preventDefault()
    const from = value || looked || { x: width / 2, y: height / 2 }, step = width / (event.shiftKey ? 25 : 200)
    onChange(clampDevicePoint({ x: from.x + way[0] * step, y: from.y + way[1] * step }, width, height))
  }
  return <section className="flex min-w-0 flex-col gap-2">
    <div className="flex min-h-9 items-center justify-between gap-2"><h3 className="m-0 text-base font-semibold wrap-anywhere">{title}</h3>
      <span className="flex shrink-0 gap-1"><SmallButton aria-label={`Zoom out: ${title}`} disabled={zoom === 0} onClick={() => change(-1)}>−</SmallButton><SmallButton aria-label={`Zoom in: ${title}`} disabled={zoom === ZOOMS.length - 1} onClick={() => change(1)}>+</SmallButton></span></div>
    <div ref={box} role="group" tabIndex={0} aria-label={`${title}. ${value ? `Chosen: ${Math.round(value.x)}, ${Math.round(value.y)}.` : 'Nothing chosen yet.'} Click the place, or move it with the arrow keys.`} onKeyDown={press} style={{ aspectRatio: `${width} / ${height}` }}
      className={cn('max-h-[38vh] min-h-40 w-full overflow-auto rounded-lg bg-white ring-1 focus-visible:outline-3 focus-visible:outline-ring', value ? 'ring-border' : 'ring-[#c94e28]')}>
      <div ref={paper} data-place-picker onClick={pick} className="relative cursor-crosshair overflow-hidden" style={{ width: `${ZOOMS[zoom] * 100}%`, aspectRatio: `${width} / ${height}` }}>
        {image && <img src={image} alt="" draggable={false} className="block size-full"/>}
        {marks.map(mark => <span key={mark.name} className={cn('pointer-events-none absolute flex -translate-y-1/2 items-center gap-1 text-[13px] font-semibold whitespace-nowrap text-[#0f2030]', edge(mark) ? 'translate-x-1.5 flex-row-reverse' : '-translate-x-1.5')} style={named(mark)}><span className="size-3 rounded-full border-2 border-white bg-[#0b6e4f] shadow"/><span className="rounded bg-white/85 px-1">{mark.name}</span></span>)}
        {value && <span data-chosen-place className="pointer-events-none absolute size-6 -translate-1/2 rounded-full border-3 border-[#c94e28] bg-[#c94e28]/20 shadow" style={at(value)}/>}
      </div>
    </div>
    {children}
  </section>
}
