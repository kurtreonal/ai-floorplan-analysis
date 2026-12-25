/* @vitest-environment jsdom */

import { useEffect } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import Viewer3DPage from './Viewer3DPage.jsx'
import fixture from '../../../../fixtures/canonical_geometry_v1.json'
import extensionFixture from '../../../../fixtures/canonical_extension_v2.json'
import { fetchCurrentLayout } from '../../api/layouts.js'
import { routingRequest } from '../../api/routing.js'
vi.mock('../../api/layouts.js', () => ({ fetchCurrentLayout: vi.fn() }))
vi.mock('../../api/routing.js', () => ({ routingRequest: vi.fn().mockResolvedValue(null) }))

const mocks = vi.hoisted(() => ({ reset: vi.fn(), canvasRenders: vi.fn(), canvasRoutes: vi.fn(), canvasInspection: vi.fn(), circuitPreview: null }))

vi.mock('../routing/CircuitPlanningPanel.jsx', () => ({
  CircuitPlanningPanel: ({ onPreview }) => <button onClick={() => onPreview(mocks.circuitPreview)}>Test circuit preview</button>,
}))

vi.mock('./Viewer3DCanvas.jsx', () => ({
  Viewer3DCanvas: ({ controlsRef, onControlsReady, scene, routeSegments, inspectUnderground }) => {
    useEffect(() => {
      controlsRef.current = { reset: mocks.reset }
      onControlsReady(true)
      return () => {
        controlsRef.current = null
        onControlsReady(false)
      }
    }, [controlsRef, onControlsReady])
    mocks.canvasRenders(scene)
    mocks.canvasRoutes(routeSegments)
    mocks.canvasInspection(inspectUnderground)
    return <div data-testid="viewer-canvas" />
  },
}))

// View tools and the inspector are collapsible panels that start closed.
const openPanels = () => screen.queryAllByRole('button', { name: /^Reopen / }).forEach((button) => fireEvent.click(button))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  routingRequest.mockResolvedValue(null)
})

describe('3D viewer page', () => {
  it('requires explicit X-ray inspection and clears it on reload without changing depth', async () => {
    const geometry = structuredClone(fixture)
    geometry.walls = []
    const segments = [{ kind: 'underground', start: { floor_id: 2, x: 1, y: 1, elevation_meters: -2 },
      end: { floor_id: 2, x: 2.5, y: 1, elevation_meters: -2 } }]
    mocks.circuitPreview = { layout_versions: { 2: 5 }, stale: false,
      configuration: { floors: [{ floor_id: 2, offset_x: 0, offset_y: 0 }] }, result: { segments } }
    fetchCurrentLayout.mockResolvedValue({ id: 5, project_id: 15, project_floor_id: 2, version_number: 4, geometry })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    await screen.findByTestId('viewer-canvas')
    openPanels()
    expect(screen.queryByLabelText(/Inspect underground paths/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Test circuit preview' }))
    expect(mocks.canvasInspection.mock.calls.at(-1)[0]).toBe(false)
    fireEvent.click(screen.getByLabelText(/Inspect underground paths/))
    expect(mocks.canvasInspection.mock.calls.at(-1)[0]).toBe(true)
    expect(mocks.canvasRoutes.mock.calls.at(-1)[0]).toEqual(segments)
    expect(screen.getByText(/X-ray inspection only/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved layout' }))
    await screen.findByTestId('viewer-canvas')
    openPanels()
    expect(mocks.canvasInspection.mock.calls.at(-1)[0]).toBe(false)
    expect(screen.queryByLabelText(/Inspect underground paths/)).toBeNull()
  })
  it('reloads the same saved circuit segments and explicit device elevation without changing XY', async () => {
    const geometry = structuredClone(fixture)
    geometry.walls = []
    const target = geometry.symbols[0]
    const record = { id: 7, project_id: 15, version_number: 2, layout_versions: { 2: 5 }, stale: false,
      configuration: { floors: [{ floor_id: 2, offset_x: 0, offset_y: 0 }],
        targets: [{ floor_id: 2, symbol_id: target.id, ...target.position, elevation_meters: 3, wall_id: null }] },
      result: { status: 'saved_planning', algorithm: 'greedy_shared_service_tree_v1',
        horizontal_meters: 1, vertical_meters: 0, total_meters: 1, segments: [{ kind: 'ceiling_service',
          start: { floor_id: 2, ...target.position, elevation_meters: 3 },
          end: { floor_id: 2, x: target.position.x + 1, y: target.position.y, elevation_meters: 3 } }] } }
    routingRequest.mockResolvedValue(record)
    fetchCurrentLayout.mockResolvedValue({ id: 5, project_id: 15, project_floor_id: 2, version_number: 4, geometry })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    await waitFor(() => expect(mocks.canvasRenders.mock.calls.at(-1)[0].symbols[0].installation?.elevation_meters).toBe(3))
    openPanels()
    expect(mocks.canvasRoutes.mock.calls.at(-1)[0]).toEqual(record.result.segments)
    expect(mocks.canvasRenders.mock.calls.at(-1)[0].symbols[0].position).toEqual([target.position.x, geometry.floor.elevation_meters, target.position.y])
    fireEvent.change(screen.getByLabelText('Inspect device'), { target: { value: target.id } })
    expect(screen.getByText(/Entered circuit elevation: 3 mtrs absolute/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved layout' }))
    await waitFor(() => expect(routingRequest).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(mocks.canvasRenders.mock.calls.at(-1)[0].symbols[0].installation?.route_version_id).toBe(7))
  })
  it('renders the pinned circuit preview in 3D and removes it on saved-layout reload', async () => {
    const geometry = structuredClone(fixture)
    geometry.walls = []
    const segments = [{ kind: 'ceiling_service', start: { floor_id: 2, x: 1, y: 1, elevation_meters: 3 },
      end: { floor_id: 2, x: 2.5, y: 1, elevation_meters: 3 } }]
    mocks.circuitPreview = { layout_versions: { 2: 5 }, stale: false,
      configuration: { floors: [{ floor_id: 2, offset_x: 0, offset_y: 0 }] }, result: { segments } }
    fetchCurrentLayout.mockResolvedValueOnce({ id: 5, project_id: 15, project_floor_id: 2, version_number: 4, geometry })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    await screen.findByTestId('viewer-canvas')
    openPanels()
    fireEvent.click(screen.getByRole('button', { name: 'Test circuit preview' }))
    expect(mocks.canvasRoutes.mock.calls.at(-1)[0]).toEqual(segments)
    fetchCurrentLayout.mockResolvedValueOnce({ id: 8, project_id: 15, project_floor_id: 2, version_number: 5, geometry })
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved layout' }))
    await screen.findByText(/Saved version 5/)
    expect(mocks.canvasRoutes.mock.calls.at(-1)[0]).toEqual([])
  })
  it('passes saved route provenance and exact elevations to the shared scene after reload', async () => {
    const geometry = structuredClone(fixture)
    Object.assign(geometry.walls[0], { status: 'verified', height_meters: 3, thickness_meters: .15 })
    fetchCurrentLayout.mockResolvedValueOnce({ version_number: 4, geometry, extension: extensionFixture, hasExtension: true })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    await screen.findByTestId('viewer-canvas')
    openPanels()
    expect(mocks.canvasRenders.mock.calls.at(-1)[0].routeSegments[0]).toMatchObject({
      provenance: 'observed', installationMethod: 'unresolved', start: [.5, -1.5, .5], end: [2.5, 0, 1.5],
    })
    const changed = structuredClone(geometry)
    changed.routes[0].points[1].elevation_meters = 1.2
    fetchCurrentLayout.mockResolvedValueOnce({ version_number: 5, geometry: changed, extension: extensionFixture })
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved layout' }))
    await screen.findByText(/Saved version 5/)
    expect(mocks.canvasRenders.mock.calls.at(-1)[0].routeSegments[0].end).toEqual([2.5, 1.2, 1.5])
    expect(screen.getByText(/unresolved installation type/)).toBeTruthy()
  })
  it('loads the same saved canonical snapshot as 2D', async () => {
    const geometry = structuredClone(fixture)
    Object.assign(geometry.walls[0], { status: 'verified', height_meters: 3, thickness_meters: 0.15 })
    fetchCurrentLayout.mockResolvedValue({ version_number: 4, geometry })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    await screen.findByTestId('viewer-canvas')
    openPanels()
    expect(screen.getByRole('heading', { name: '3D planning workspace' })).toBeTruthy()
    expect(screen.getByText(/FLOOR #2/)).toBeTruthy()
    expect(screen.getByText(/Saved version 4/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Back to project/ }).getAttribute('href')).toBe('#/app/projects/15')
    expect(fetchCurrentLayout).toHaveBeenCalledWith(15, 2, expect.objectContaining({ signal: expect.any(AbortSignal) }))
    fireEvent.change(screen.getByLabelText('Inspect device'), { target: { value: 'detected:501' } })
    expect(screen.getByRole('heading', { name: 'Power outlet' })).toBeTruthy()
    expect(screen.getByText(/This saved snapshot is inspection-only/)).toBeTruthy()
  })

  it('resets the camera and reloads persisted geometry', async () => {
    const geometry = structuredClone(fixture)
    Object.assign(geometry.walls[0], { status: 'verified', height_meters: 3, thickness_meters: 0.15 })
    fetchCurrentLayout.mockResolvedValue({ version_number: 4, geometry })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    await screen.findByTestId('viewer-canvas')
    openPanels()
    const reset = screen.getByRole('button', { name: 'Reset view' })
    await waitFor(() => expect(reset.disabled).toBe(false))
    fireEvent.click(reset)
    expect(mocks.reset).toHaveBeenCalledOnce()
    expect(screen.getByText('3D camera reset to its initial view.')).toBeTruthy()
    const renders = mocks.canvasRenders.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Restart 3D canvas' }))
    await waitFor(() => expect(mocks.canvasRenders.mock.calls.length).toBeGreaterThan(renders))
  })
  it('shows missing layout and does not render an empty success scene', async () => {
    fetchCurrentLayout.mockRejectedValue({ status: 404 })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    expect(await screen.findByRole('heading', { name: 'This floor has no saved 3D view' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open the plans' }).getAttribute('href')).toBe('#/app/projects/15/plans')
    expect(screen.queryByTestId('viewer-canvas')).toBeNull()
  })
  it('reloads changed saved positions and removes deleted records from the scene', async () => {
    const geometry = structuredClone(fixture)
    geometry.walls = []
    fetchCurrentLayout.mockResolvedValueOnce({ version_number: 4, geometry })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    await screen.findByText(/Saved version 4/)
    openPanels()
    const updated = structuredClone(geometry)
    updated.symbols[0].position = { x: 3, y: 2 }
    updated.symbols.pop()
    fetchCurrentLayout.mockResolvedValueOnce({ version_number: 5, geometry: updated })
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved layout' }))
    expect(screen.queryByTestId('viewer-canvas')).toBeNull()
    await screen.findByText(/Saved version 5/)
    const scene = mocks.canvasRenders.mock.calls.at(-1)[0]
    expect(scene.symbols).toHaveLength(1)
    expect(scene.symbols[0].position).toEqual([3, -1.5, 2])
    expect(screen.getByText(/Power outlet \(class 7\)/)).toBeTruthy()
  })
  it('clears the previous scene when reload fails', async () => {
    const geometry = structuredClone(fixture)
    geometry.walls = []
    fetchCurrentLayout.mockResolvedValueOnce({ version_number: 4, geometry })
    render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    await screen.findByTestId('viewer-canvas')
    openPanels()
    fetchCurrentLayout.mockRejectedValueOnce({ status: 403 })
    fireEvent.click(screen.getByRole('button', { name: 'Reload saved layout' }))
    await screen.findByRole('alert')
    expect(screen.queryByTestId('viewer-canvas')).toBeNull()
    expect(screen.queryByText(/Saved version 4/)).toBeNull()
  })
  it('aborts the previous floor request and fences its late response', async () => {
    let resolveOld
    fetchCurrentLayout.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve }))
    const { rerender } = render(<Viewer3DPage projectId={15} projectFloorId={2} />)
    const oldSignal = fetchCurrentLayout.mock.calls.at(-1)[2].signal
    fetchCurrentLayout.mockRejectedValueOnce({ status: 404 })
    rerender(<Viewer3DPage projectId={15} projectFloorId={3} />)
    await screen.findByRole('heading', { name: 'This floor has no saved 3D view' })
    expect(oldSignal.aborted).toBe(true)
    resolveOld({ version_number: 99, geometry: fixture })
    await waitFor(() => expect(screen.queryByText(/Saved version 99/)).toBeNull())
    expect(screen.queryByTestId('viewer-canvas')).toBeNull()
  })
})
