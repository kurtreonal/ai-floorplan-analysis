/* @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Canvas } from '@react-three/fiber'
import { CanonicalScene } from './CanonicalScene.jsx'
import { DraftWiring3D } from './DraftWiring3D.jsx'
import { Viewer3DCanvas } from './Viewer3DCanvas.jsx'

vi.mock('@react-three/fiber', () => ({ Canvas: vi.fn(({ fallback }) => <div data-testid="r3f-canvas">{fallback}</div>) }))
vi.mock('./ViewerCameraControls.jsx', () => ({ ViewerCameraControls: () => null }))

afterEach(() => { cleanup(); vi.clearAllMocks() })
const scene = { previewOnly: true, target: [0, 0, 0], extent: 10, elevation: 0, walls: [], rooms: [], draftWires: [],
  symbols: [{ id: 's1', position: [1, 0, 1], classification: { name: 'Outlet' }, presentation: { family: 'outlet', label: 'Outlet' } }] }
const drawn = type => Canvas.mock.calls.at(-1)[0].children.find(child => child?.type === type).props

describe('the 3D plan to look at', () => {
  it('turns and moves without a mode to switch', () => {
    render(<Viewer3DCanvas controlsRef={{ current: null }} />)
    expect(screen.queryByRole('button', { name: 'Orbit' })).toBeNull()
    expect(screen.getByText(/Left-drag orbit · right-drag look/)).toBeTruthy()
    expect(screen.getByText(/Left drag to orbit/)).toBeTruthy()
  })
  it('shows what is selected but never lets anything be changed', () => {
    const select = vi.fn(), controlsRef = { current: { focus: vi.fn() } }
    render(<Viewer3DCanvas scene={scene} controlsRef={controlsRef} selectedSymbolId="s1" onSelectSymbol={select} />)
    expect(screen.getByRole('complementary', { name: 'Selected device' }).textContent).toMatch(/Outlet/)
    fireEvent.pointerDown(screen.getByRole('region', { name: '3D viewer' }), { button: 0 })
    fireEvent.pointerUp(screen.getByRole('region', { name: '3D viewer' }), { button: 0 })
    drawn(CanonicalScene).onSelectSymbol('s1', { delta: 0, button: 0 })
    expect(select).toHaveBeenCalledExactlyOnceWith('s1', { delta: 0, button: 0 })
    expect(controlsRef.current.focus).toHaveBeenCalledOnce()
    expect(drawn(CanonicalScene).onMoveSymbol).toBeUndefined()
    expect(drawn(DraftWiring3D).onMoveWirePoint).toBeUndefined()
  })
})
