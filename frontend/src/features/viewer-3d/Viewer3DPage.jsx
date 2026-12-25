import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { orderNamed } from '../../utils/listOrder.js'
import { fetchCurrentLayout } from '../../api/layouts.js'
import { buildCanonicalScene } from './canonicalScene.js'
import { bindCircuitMounting } from './circuitMounting.js'
import { useSavedRoute } from '../routing/useSavedRoute.js'
import { projectRoute } from '../routing/routeProjection.js'
import { RoutingPanel } from '../routing/RoutingPanel.jsx'
import { CircuitPlanningPanel } from '../routing/CircuitPlanningPanel.jsx'

import { getLayoutHref, getProjectHref } from '../../routes/projectRoutes.js'
import { Viewer3DCanvas } from './Viewer3DCanvas.jsx'
import { Viewer3DErrorBoundary } from './Viewer3DErrorBoundary.jsx'
import { OlderPageNotice } from '../projects/OlderPageNotice.jsx'
import './viewer3d.css'
import { Button } from '../../components/ui/button.jsx'
import { PageLoading } from '../../components/ui/loading.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { ViewportFrame } from '../../components/ViewportFrame.jsx'
import { WorkspacePanel } from '../../components/WorkspacePanel.jsx'


export default function Viewer3DPage({ projectId, projectFloorId }) {
  return <SavedViewer key={`${projectId}:${projectFloorId}`} projectId={projectId} projectFloorId={projectFloorId} />
}

function SavedViewer({ projectId, projectFloorId }) {
  const controlsRef = useRef(null)
  const [controlsReady, setControlsReady] = useState(false)
  const [canvasAttempt, setCanvasAttempt] = useState(0)
  const [selectedSymbolId, setSelectedSymbolId] = useState(null)
  const [showRoof, setShowRoof] = useState(false)
  const [inspectUnderground, setInspectUnderground] = useState(false)
  const [circuitPreview, setCircuitPreview] = useState(null)
  const [layoutState, setLayoutState] = useState({ status: 'loading' })
  const [route, setRoute] = useSavedRoute(projectId, layoutState.layout?.id)
  const displayRecord = circuitPreview ?? route
  const displayScene = useMemo(() => layoutState.status === 'ready'
    ? bindCircuitMounting(layoutState.scene, displayRecord, layoutState.layout) : null, [layoutState, displayRecord])
  const displayRoutes = useMemo(() => layoutState.status === 'ready'
    ? projectRoute(displayRecord, layoutState.layout) : [], [layoutState, displayRecord])
  useEffect(() => {
    const controller = new AbortController()
    fetchCurrentLayout(projectId, projectFloorId, { signal: controller.signal }).then((layout) => {
      if (!controller.signal.aborted) setLayoutState({ status: 'ready', layout, scene: buildCanonicalScene(layout.geometry, layout.extension) })
    }).catch((error) => {
      if (controller.signal.aborted) return
      setLayoutState({ status: error.status === 404 ? 'missing' : 'error', message: error.message === 'Approve wall height and thickness before opening metric 3D.'
          ? error.message : 'The saved layout could not be loaded. Check your session and access, then retry.' })
    })
    return () => controller.abort()
  }, [projectId, projectFloorId, canvasAttempt])
  const [announcement, setAnnouncement] = useState('3D camera controls are loading.')
  const handleControlsReady = useCallback((ready) => {
    setControlsReady(ready)
    if (ready) setAnnouncement('3D camera controls are ready.')
  }, [])

  function resetCamera() {
    controlsRef.current?.reset()
    setAnnouncement('3D camera reset to its initial view.')
  }

  function reloadLayout() {
    setInspectUnderground(false)
    setCircuitPreview(null)
    setLayoutState({ status: 'loading' })
    setControlsReady(false)
    setSelectedSymbolId(null)
    setCanvasAttempt((attempt) => attempt + 1)
  }

  if (layoutState.status === 'missing') {
    return <OlderPageNotice projectId={projectId} title="This floor has no saved 3D view">This page is for layouts that were saved in an older version. The plans of this floor open in the plan editor; choose View 3D there.</OlderPageNotice>
  }

  return (
    <article className="viewer-3d-page" data-theme="light" aria-labelledby="viewer-3d-title">
      <a className="viewer-3d-back-link" href={getProjectHref(projectId)}>← Back to project</a>
      <header className="viewer-3d-header">
        <div>
          <span className="project-kicker mono">SAVED 3D LAYOUT · FLOOR #{projectFloorId}</span>
          <h1 id="viewer-3d-title">3D planning workspace</h1>
          <p>Room surfaces, walls and named electrical devices from the shared saved layout.</p>
        </div>
      </header>

      <div className="studio-mode-bar"><Button variant="ghost" size="sm" asChild><a href={getLayoutHref(projectId, projectFloorId)}><Icon name="layers"/>Compare saved 2D layout</a></Button><span className="studio-mode-active"><Icon name="cube"/>3D viewer</span><span className="mono">SAVED GEOMETRY · NO SEPARATE 3D MODEL</span></div>

      <p className="viewer-3d-scope-note" role="note">
        Devices use illustrative sizes. Configured circuit devices use entered planning elevations; others use visual mounting defaults. Neither is electrical approval. Reload after saving 2D changes.
      </p>
      <ViewportFrame title="3D viewer" status={layoutState.status === 'error' ? layoutState.message : 'Saved planning geometry'}>
      <div className="studio-viewer-workbench">
      <WorkspacePanel title="3D view tools" className="studio-viewer-tools"><span className="project-kicker mono">CAMERA</span><Button variant="outline" disabled={!controlsReady} onClick={resetCamera}><Icon name="rotate-left"/>Reset view</Button><Button variant="outline" disabled={!controlsReady} onClick={() => controlsRef.current?.top()}><Icon name="plan"/>Top view</Button><Button variant="outline" disabled={!controlsReady} onClick={resetCamera}><Icon name="cube"/>Perspective view</Button><Button variant="outline" disabled={layoutState.status === 'loading'} onClick={reloadLayout}><Icon name="redo"/>Reload saved layout</Button></WorkspacePanel>
      <div className="studio-viewer-scene">
      <Button variant="outline" size="sm" aria-pressed={showRoof} onClick={() => setShowRoof((value) => !value)}>{showRoof ? 'Hide roof' : 'Show roof'}</Button>
      {displayRoutes.some((segment) => segment.kind.startsWith('underground')) && <label>
        <input type="checkbox" checked={inspectUnderground} onChange={(event) => setInspectUnderground(event.target.checked)} /> Inspect underground paths through floor (X-ray)
      </label>}
      {inspectUnderground && <p role="note">X-ray inspection only: blue paths retain their entered below-floor elevation; the floor is not penetrated visually or modified.</p>}
      {layoutState.status === 'loading' && <PageLoading label="Building the 3D view…"/>}
      {layoutState.status === 'error' && <p role="alert">{layoutState.message}</p>}
      {layoutState.status === 'ready' && <Viewer3DErrorBoundary
        key={canvasAttempt}
        projectId={projectId}
        title="3D canvas unavailable"
      >
        <Viewer3DCanvas scene={displayScene} showRoof={showRoof} routeSegments={displayRoutes} inspectUnderground={inspectUnderground} controlsRef={controlsRef} onControlsReady={handleControlsReady}
          selectedSymbolId={selectedSymbolId} onSelectSymbol={setSelectedSymbolId} />
      </Viewer3DErrorBoundary>}
      </div>
      <WorkspacePanel title="3D inspector" className="studio-viewer-inspector"><span className="project-kicker mono">SAVED SNAPSHOT</span><h2>Geometry & provenance</h2>
      {layoutState.status === 'ready' && <>
        <label className="studio-field">Inspect device<select value={selectedSymbolId || ''} onChange={(event) => setSelectedSymbolId(event.target.value || null)}>
          <option value="">Select a device</option>{orderNamed(layoutState.scene.symbols, symbol => symbol.classification.name).map((symbol) => <option key={symbol.id} value={symbol.id}>{symbol.classification.name} · {symbol.id}</option>)}
        </select></label>
        {displayScene.symbols.filter((symbol) => symbol.id === selectedSymbolId).map((symbol) => <div key={symbol.id}>
          <h3>{symbol.classification.name}</h3><p>X {symbol.position[0]} mtrs · Y {symbol.position[2]} mtrs<br />{symbol.status} · {symbol.id}</p>
          {symbol.installation && <p>Entered circuit elevation: {symbol.installation.elevation_meters} mtrs absolute. {symbol.installation.state === 'saved_planning' ? 'Saved planning input' : 'Unsaved preview input'}; not engineering approval.</p>}
          <p>This saved snapshot is inspection-only. Use the review workspace for classification or removal, or saved 2D for supported position edits.</p>
        </div>)}
      </>}
      {layoutState.status === 'ready' && <p role="note">Saved wiring uses its stored elevations; an unresolved installation type is not a ceiling or underground approval. Generated ceiling/service runs are orange; wall rises/drops are muted and dashed. Underground runs and floor passages are blue and dashed, using entered planning depth—not engineering approval.</p>}
      {layoutState.status === 'ready' && layoutState.scene.omittedRouteSegmentCount > 0 && <p role="note">{layoutState.scene.omittedRouteSegmentCount} cross-floor wiring segments are omitted until floor alignment is available.</p>}
      {layoutState.status === 'ready' && layoutState.layout.hasExtension && <p role="note">Additional openings and panels remain in saved review data and are not rendered here.</p>}
      {layoutState.status === 'ready' && <p>Source plane: {layoutState.scene.width} × {layoutState.scene.depth} mtrs; floor elevation: {layoutState.scene.elevation} mtrs. The rectangle represents the source image extent; room surfaces follow saved boundaries.</p>}
      {layoutState.status === 'ready' && layoutState.scene.omittedWallCount > 0 && <p role="note">{layoutState.scene.omittedWallCount} unverified or zero-length walls are omitted. Verified walls require stored height and thickness.</p>}
      <p className="sr-only" aria-live="polite">{announcement}</p>

      {layoutState.status === 'ready' && <p>Saved version {layoutState.layout.version_number}: {layoutState.scene.rooms.length} rooms, {layoutState.scene.walls.length} verified walls, {layoutState.scene.symbols.length} symbols.</p>}
      {layoutState.status === 'ready' && <details>
        <summary>Reviewed electrical symbols ({layoutState.scene.symbols.length})</summary>
        <ul>{orderNamed(layoutState.scene.symbols, symbol => symbol.classification.name).map((symbol) => <li key={symbol.id}>
          {symbol.classification.name} (class {symbol.classification.id}) — {symbol.id}; {symbol.status === 'manually_added' ? 'manually added' : 'confirmed'}; x {symbol.position[0]} mtrs, y {symbol.position[2]} mtrs.
        </li>)}</ul>
      </details>}
      </WorkspacePanel>
      </div>
      </ViewportFrame>
      {layoutState.status === 'ready' && <RoutingPanel key={layoutState.layout.id} layout={layoutState.layout} record={route} onSaved={(saved) => { setCircuitPreview(null); setRoute(saved) }} />}
      {layoutState.status === 'ready' && <CircuitPlanningPanel key={`circuit:${layoutState.layout.id}`} layout={layoutState.layout} record={route} onPreview={setCircuitPreview} onSaved={setRoute} />}

      <section className="viewer-3d-help" aria-labelledby="viewer-3d-help-title">
        <h2 id="viewer-3d-help-title">Camera controls</h2>
        <ul>
          <li>Left-drag or use one finger to orbit around the origin.</li>
          <li>Right-drag or use a modified left-drag to pan.</li>
          <li>Use the wheel, middle button, or a two-finger gesture to zoom.</li>
        </ul>
        <button
          className="viewer-3d-retry"
          type="button"
          onClick={reloadLayout}
        >
          Restart 3D canvas
        </button>
      </section>
    </article>
  )
}
