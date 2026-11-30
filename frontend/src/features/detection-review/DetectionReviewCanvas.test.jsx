/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DetectionReviewCanvas } from './DetectionReviewCanvas.jsx'

vi.mock('react-konva', () => {
  const container = (name) => function MockContainer({ children, onClick }) {
    return <div data-konva={name} onClick={onClick}>{children}</div>
  }
  const shape = (name) => function MockShape() { return <span data-konva={name} /> }
  return {
    Stage: container('Stage'), Layer: container('Layer'), Group: container('Group'),
    Image: shape('Image'), Line: shape('Line'), Rect: shape('Rect'), Circle: shape('Circle'), Text: shape('Text'),
  }
})

afterEach(cleanup)
// Detection results always carry both classes (validated in api/detections.js).
const outlet = { original_class: { id: 1, name: 'Outlet' }, authoritative_class: { id: 1, name: 'Outlet' } }

describe('detection review canvas', () => {
  it('uses four layers and keeps wall/symbol selection read-only', () => {
    const onSelect = vi.fn()
    const walls = [
      { id: 1, status: 'detected', raw_pixels: { start: { x: 0, y: 1 }, end: { x: 10, y: 1 } } },
      { id: 2, status: 'verified', raw_pixels: { start: { x: 0, y: 2 }, end: { x: 10, y: 2 } } },
    ]
    const symbols = [{
      id: 4, status: 'needs_review', center: { x: 4, y: 5 }, ...outlet,
      bounding_box: { x_min: 2, y_min: 3, x_max: 8, y_max: 9 },
    }]
    const { container } = render(
      <DetectionReviewCanvas image={{}} imageWidth={100} imageHeight={80} walls={walls} symbols={symbols} manualSymbols={[]} selectedKey="detected:4" onSelect={onSelect} />,
    )
    const layers = container.querySelectorAll('[data-konva="Layer"]')
    expect(layers).toHaveLength(4)
    expect(layers[1].querySelectorAll('[data-konva="Line"]')).toHaveLength(2)
    // One interactive marker per detection (bounding box plus legend glyph) and one selection outline.
    expect(layers[2].children).toHaveLength(1)
    expect(layers[3].querySelectorAll('[data-konva="Rect"]')).toHaveLength(1)
    fireEvent.click(container.querySelector('[data-konva="Group"]'))
    expect(onSelect).toHaveBeenCalledWith('detected:4')
    expect(screen.getByText(/source pixel coordinates/)).toBeTruthy()
    expect(container.querySelector('[draggable]')).toBeNull()
  })

  it('renders persisted and draft manual markers without detected-ID collisions', () => {
    const { container } = render(
      <DetectionReviewCanvas
        image={{}} imageWidth={100} imageHeight={80} walls={[]}
        symbols={[{ id: 4, status: 'detected', review: null, ...outlet, center: { x: 5, y: 5 }, bounding_box: { x_min: 1, y_min: 1, x_max: 9, y_max: 9 } }]}
        manualSymbols={[{ id: 4, status: 'manually_added', ...outlet, center: { x: 20, y: 30 } }]}
        selectedKey="manual:4" onSelect={() => {}} placementMode draft={{ x: 40, y: 50 }}
      />,
    )
    const [, , markers, overlay] = container.querySelectorAll('[data-konva="Layer"]')
    // Detected and manual markers with the same numeric ID stay separate.
    expect(markers.children).toHaveLength(2)
    // Manual hit area, its selection ring and the draft placement marker.
    expect(markers.querySelectorAll('[data-konva="Circle"]')).toHaveLength(1)
    expect(overlay.querySelectorAll('[data-konva="Circle"]')).toHaveLength(2)
  })
})
