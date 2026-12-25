import { useEffect, useRef, useState } from 'react'

import { fetchCurrentLayout, LayoutApiError, saveCurrentLayout } from '../../api/layouts.js'
import { fetchReviewImage } from '../../api/reviewImages.js'
import { canonicalGeometriesEqual, moveCanonicalSymbol } from '../../geometry/canonicalGeometry.js'
import { getProjectHref, getViewer3dHref } from '../../routes/projectRoutes.js'
import { CanonicalLayoutCanvas } from './CanonicalLayoutCanvas.jsx'
import { LayoutLayerControls } from './LayoutLayerControls.jsx'
import { LayoutSymbolEditor } from './LayoutSymbolEditor.jsx'
import { resolveBlueprintProvenance } from './layoutCanvasGeometry.js'
import { LAYOUT_LAYER_LABELS } from './layoutLayers.js'
import { OlderPageNotice } from '../projects/OlderPageNotice.jsx'
import './layoutEditor.css'
import { useSavedRoute } from '../routing/useSavedRoute.js'
import { projectRoute } from '../routing/routeProjection.js'
import { CircuitPlanningPanel } from '../routing/CircuitPlanningPanel.jsx'
import { Button } from '../../components/ui/button.jsx'
import { PageLoading } from '../../components/ui/loading.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { useUserPreferences } from '../settings/useUserPreferences.js'
import { formatDisplayLength } from '../settings/userPreferences.js'
import { ViewportFrame } from '../../components/ViewportFrame.jsx'
import { WorkspacePanel } from '../../components/WorkspacePanel.jsx'

const INITIAL_VISIBILITY = Object.freeze({
  blueprint: true, walls: true, wallFootprints: false, rooms: true, symbols: true, routes: true,
})
const INITIAL_SAVE_STATE = Object.freeze({ status: 'idle', error: null, idempotencyKey: null })
const NOOP = () => {}

function decodeImage(url) {
  return new Promise((resolve, reject) => {
    const image = new window.Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('decode failed'))
    image.src = url
  })
}

function pageError(error) {
  if (error instanceof LayoutApiError) {
    if (error.status === 403 || error.status === 404) return { kind: 'missing', message: 'No current layout is available for this project floor.' }
    if (error.status === 422) return { kind: 'invalid', message: 'The 2D layout address or data is invalid.' }
  }
  return { kind: 'temporary', message: 'The current 2D layout could not be loaded safely. Please try again.' }
}

function saveFailure(error) {
  if (!(error instanceof LayoutApiError)) {
    return { status: 'uncertain', message: 'The save result is uncertain. Check the server before retrying.' }
  }
  if (error.status === 403) return { status: 'access-lost', message: 'Your edit access changed. This layout is now read-only.' }
  if (error.status === 404) return { status: 'idle', message: 'This layout context is no longer available. Your unsaved changes were not saved.' }
  if (error.status === 422) return { status: 'idle', message: 'The canonical geometry is invalid and was not saved.' }
  if (error.status === 409) {
    return {
      status: 'conflict',
      message: error.code === 'IDEMPOTENCY_KEY_CONFLICT'
        ? 'This save identity conflicts with an earlier request. Reload before editing again.'
        : 'A newer layout version exists. Reload before editing again.',
    }
  }
  if (error.status === 0 || error.status === 503) {
    return { status: 'uncertain', message: 'The save result is uncertain. Check the server before retrying.' }
  }
  return { status: 'idle', message: 'The layout changes could not be saved. Please try again.' }
}

export function LayoutEditorPage({ projectId, projectFloorId, session, onDirtyChange = NOOP }) {
  const { preferences } = useUserPreferences()
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({
    status: 'loading', serverLayout: null, draft: null,
    image: null, blueprintWarning: null, error: null,
  })
  const [visibility, setVisibility] = useState(() => ({ ...INITIAL_VISIBILITY,
    blueprint: preferences.blueprint, walls: preferences.walls, symbols: preferences.symbols, routes: preferences.wiring,
  }))
  const [route, setRoute] = useSavedRoute(projectId, state.serverLayout?.id)
  const [circuitPreview, setCircuitPreview] = useState(null)
  const [selectedSymbolId, setSelectedSymbolId] = useState(null)
  const [saveState, setSaveState] = useState(INITIAL_SAVE_STATE)
  const [announcement, setAnnouncement] = useState('All canonical layout layers are visible.')
  const saveControllerRef = useRef(null)
  const draftDirty = state.status === 'ready' && !canonicalGeometriesEqual(state.serverLayout.geometry, state.draft)

  useEffect(() => {
    onDirtyChange(draftDirty)
    return () => onDirtyChange(false)
  }, [draftDirty, onDirtyChange])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    let objectUrl = null
    saveControllerRef.current?.abort()

    async function load() {
      setState({ status: 'loading', serverLayout: null, draft: null, image: null, blueprintWarning: null, error: null })
      try {
        const serverLayout = await fetchCurrentLayout(projectId, projectFloorId, { signal: controller.signal })
        let image = null
        let blueprintWarning = null
        const provenance = resolveBlueprintProvenance(serverLayout.geometry)
        if (!provenance) {
          blueprintWarning = 'The aligned blueprint is unavailable because this snapshot has missing or mixed processing provenance.'
        } else {
          try {
            const blob = await fetchReviewImage(
              provenance.floorPlanId, provenance.processingJobId, { signal: controller.signal },
            )
            objectUrl = URL.createObjectURL(blob)
            image = await decodeImage(objectUrl)
            const coordinateSystem = serverLayout.geometry.coordinate_system
            if (image.naturalWidth !== coordinateSystem.image_width_pixels
              || image.naturalHeight !== coordinateSystem.image_height_pixels) {
              image = null
              blueprintWarning = 'The aligned blueprint dimensions do not match this canonical snapshot.'
            }
          } catch (error) {
            if (error.name === 'AbortError') throw error
            image = null
            blueprintWarning = 'The aligned blueprint could not be loaded safely. Canonical geometry remains available.'
          }
        }
        if (active) {
          setState({ status: 'ready', serverLayout, draft: serverLayout.geometry, image, blueprintWarning, error: null })
        }
      } catch (error) {
        if (!active || error.name === 'AbortError') return
        if (error instanceof LayoutApiError && error.status === 401) {
          window.location.replace('#/signin?reason=session-expired')
          return
        }
        setState({ status: 'error', serverLayout: null, draft: null, image: null, blueprintWarning: null, error: pageError(error) })
      }
    }

    load()
    return () => {
      active = false
      controller.abort()
      saveControllerRef.current?.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attempt, projectFloorId, projectId])

  function toggleLayer(layer) {
    setVisibility((current) => {
      const next = { ...current, [layer]: !current[layer] }
      setAnnouncement(`${LAYOUT_LAYER_LABELS[layer]} layer ${next[layer] ? 'visible' : 'hidden'}.`)
      return next
    })
  }

  function retryLoad() {
    setCircuitPreview(null)
    setSelectedSymbolId(null)
    setSaveState(INITIAL_SAVE_STATE)
    setAttempt((value) => value + 1)
  }

  function selectSymbol(symbolId) {
    setSelectedSymbolId(symbolId)
    setAnnouncement(`Selected canonical symbol ${symbolId}.`)
  }

  function replaceDraft(nextGeometry) {
    setCircuitPreview(null)
    setState((current) => current.status === 'ready' ? { ...current, draft: nextGeometry } : current)
    setSaveState(INITIAL_SAVE_STATE)
    setAnnouncement('Symbol position updated in the unsaved canonical layout.')
  }

  function moveSymbol(symbolId, position) {
    if (state.status !== 'ready' || state.serverLayout.hasExtension) return
    try {
      replaceDraft(moveCanonicalSymbol(state.draft, symbolId, position))
    } catch {
      setSaveState({ ...INITIAL_SAVE_STATE, error: 'The symbol position is invalid.' })
    }
  }

  function adoptSavedLayout(serverLayout, message) {
    setCircuitPreview(null)
    setState((current) => ({ ...current, serverLayout, draft: serverLayout.geometry }))
    if (!serverLayout.geometry.symbols.some((symbol) => symbol.id === selectedSymbolId)) setSelectedSymbolId(null)
    setSaveState(INITIAL_SAVE_STATE)
    setAnnouncement(message)
  }

  async function reconcileUncertainSave() {
    if (state.status !== 'ready' || saveState.status !== 'uncertain') return
    const controller = new AbortController()
    saveControllerRef.current = controller
    setSaveState((current) => ({ ...current, status: 'reconciling', error: null }))
    try {
      const current = await fetchCurrentLayout(projectId, projectFloorId, { signal: controller.signal })
      if (canonicalGeometriesEqual(current.geometry, state.draft)) {
        adoptSavedLayout(current, `Layout version ${current.version_number} is saved.`)
      } else if (current.id === state.serverLayout.id
        && current.version_number === state.serverLayout.version_number
        && canonicalGeometriesEqual(current.geometry, state.serverLayout.geometry)) {
        setSaveState((previous) => ({ ...previous, status: 'idle', error: 'The server still has the previous version. Select Save layout again to retry.' }))
        setAnnouncement('The previous server version is unchanged. A controlled save retry is available.')
      } else {
        setSaveState((previous) => ({ ...previous, status: 'conflict', error: 'A different layout version now exists. Discard these changes or reload before editing again.' }))
        setAnnouncement('A conflicting server layout was found. No overwrite was attempted.')
      }
    } catch (error) {
      if (error.name === 'AbortError') return
      if (error instanceof LayoutApiError && error.status === 401) {
        window.location.replace('#/signin?reason=session-expired')
        return
      }
      setSaveState((previous) => ({ ...previous, status: 'uncertain', error: 'The current server layout could not be checked. Your unsaved draft is retained.' }))
    } finally {
      if (saveControllerRef.current === controller) saveControllerRef.current = null
    }
  }

  async function saveLayout() {
    if (state.serverLayout?.hasExtension) return
    if (saveState.status === 'uncertain') {
      await reconcileUncertainSave()
      return
    }
    if (state.status !== 'ready' || saveState.status !== 'idle') return
    if (canonicalGeometriesEqual(state.serverLayout.geometry, state.draft)) return
    const controller = new AbortController()
    const idempotencyKey = saveState.idempotencyKey ?? globalThis.crypto.randomUUID()
    saveControllerRef.current = controller
    setSaveState({ status: 'saving', error: null, idempotencyKey })
    try {
      const saved = await saveCurrentLayout(projectId, projectFloorId, state.draft, {
        signal: controller.signal,
        expectedVersionNumber: state.serverLayout.version_number,
        idempotencyKey,
      })
      adoptSavedLayout(saved, `Layout version ${saved.version_number} saved successfully.`)
    } catch (error) {
      if (error.name === 'AbortError') return
      if (error instanceof LayoutApiError && error.status === 401) {
        window.location.replace('#/signin?reason=session-expired')
        return
      }
      const failure = saveFailure(error)
      setSaveState({ status: failure.status, error: failure.message, idempotencyKey })
      setAnnouncement(failure.message)
    } finally {
      if (saveControllerRef.current === controller) saveControllerRef.current = null
    }
  }

  function cancelChanges() {
    if (state.status !== 'ready') return
    setState((current) => ({ ...current, draft: current.serverLayout.geometry }))
    setSaveState(INITIAL_SAVE_STATE)
    setAnnouncement('Unsaved symbol position changes were discarded.')
  }

  if (state.status === 'loading') return <PageLoading label="Opening the layout…"/>

  if (state.status === 'error' && state.error.kind === 'missing') {
    return <OlderPageNotice projectId={projectId} title="This floor has no saved 2D layout">This page is for layouts that were saved in an older version. The plans of this floor open in the plan editor, in 2D and in 3D.</OlderPageNotice>
  }

  if (state.status === 'error') {
    return (
      <section className="layout-page-state layout-page-error" aria-labelledby="layout-error-title">
        <h1 id="layout-error-title">2D layout unavailable</h1>
        <p role="alert">{state.error.message}</p>
        {state.error.kind === 'temporary' && <Button type="button" variant="outline" onClick={retryLoad}>Try again</Button>}
        <a href={getProjectHref(projectId)}>Back to project</a>
      </section>
    )
  }

  const { serverLayout, draft: geometry } = state
  const dirty = draftDirty
  const roleAllowsEditing = session?.user?.role === 'DESIGNER'
  const canEdit = roleAllowsEditing && saveState.status !== 'access-lost' && !serverLayout.hasExtension
  const busy = ['saving', 'reconciling'].includes(saveState.status)
  const editBlocked = busy || ['uncertain', 'conflict'].includes(saveState.status)
  const saveDisabled = !canEdit || !dirty || busy || saveState.status === 'conflict'
  const counts = {
    walls: geometry.walls.length, rooms: geometry.rooms.length,
    symbols: geometry.symbols.length, routes: geometry.routes.length,
  }

  return (
    <article className="layout-editor-page" data-theme="light" aria-labelledby="layout-page-title">
      <a className="layout-back-link" href={getProjectHref(projectId)}>← Back to project</a>
      <div className="studio-mode-bar"><span className="studio-mode-active"><Icon name="layers"/>2D editor</span>{!dirty && !busy && <Button variant="ghost" size="sm" asChild><a href={getViewer3dHref(projectId, projectFloorId)}><Icon name="cube"/>View saved layout in 3D</a></Button>}<span className="mono">SHARED CANONICAL SNAPSHOT · V{serverLayout.version_number}</span></div>
      {dirty && <p role="note">Save or discard your position changes before comparing the saved 3D layout.</p>}
      {serverLayout.hasExtension && <p role="note">This layout includes reviewed extension data. Use its interpretation review workspace to edit it; this base-layout editor is read-only to preserve that data.</p>}
      <header className="layout-page-header">
        <div>
          <span className="project-kicker mono">CURRENT CANONICAL LAYOUT · VERSION {serverLayout.version_number}</span>
          <h1 id="layout-page-title">{geometry.floor.name} 2D layout</h1>
          <p>Canonical symbol positions can be reviewed and saved for planning.</p>
        </div>
        {!canEdit && <p className="layout-readonly-note" role="note">{session?.user?.role === 'ADMIN' ? 'Admin read-only view' : 'Read-only view'}</p>}
      </header>

      <dl className="layout-metadata">
        <div><dt>Project ID</dt><dd>{serverLayout.project_id}</dd></div>
        <div><dt>Floor ID</dt><dd>{serverLayout.project_floor_id}</dd></div>
        <div><dt>Elevation</dt><dd>{formatDisplayLength(geometry.floor.elevation_meters, preferences.units)}</dd></div>
        <div><dt>Source floor-plan ID</dt><dd>{serverLayout.floor_plan_id}</dd></div>
      </dl>
      {route && <p>Generated route version {route.version_number}: {formatDisplayLength(route.result.total_meters, preferences.units)} (backend total). {route.stale || dirty ? 'Layout changed — route overlay hidden until saved and recalculated.' : 'Saved route overlay shown.'}</p>}

      {state.blueprintWarning && <p className="layout-blueprint-warning" role="status">{state.blueprintWarning}</p>}

      <div className={`layout-save-bar ${dirty ? 'is-dirty' : 'is-saved'}`}>
        <p><strong>{dirty ? 'Unsaved position changes' : 'All position changes saved'}</strong><br />Server layout version {serverLayout.version_number}</p>
        {(canEdit || dirty) && (
          <div className="layout-save-actions">
            {canEdit && (
              <Button disabled={saveDisabled} onClick={saveLayout}><Icon name="save"/>
                {saveState.status === 'saving' ? 'Saving…' : saveState.status === 'reconciling' ? 'Checking server…' : saveState.status === 'uncertain' ? 'Check server before retry' : 'Save layout'}
              </Button>
            )}
            <button className="btn btn-ghost" type="button" disabled={!dirty || busy} onClick={cancelChanges}>Cancel changes</button>
          </div>
        )}
      </div>
      {saveState.error && <p className="layout-save-error" role="alert">{saveState.error}</p>}

      <p className="sr-only" aria-live="polite">{announcement}</p>
      <ViewportFrame title="2D editor" status={saveState.error || (dirty ? 'Unsaved position changes' : `Saved version ${serverLayout.version_number}`)}>
      <div className="studio-editor-workbench">
      <WorkspacePanel title="Layers" className="studio-editor-layers"><LayoutLayerControls visibility={visibility} onChange={toggleLayer} /></WorkspacePanel>
      <CanonicalLayoutCanvas
        routeSegments={dirty ? [] : projectRoute(circuitPreview ?? route, serverLayout)}
        geometry={geometry}
        blueprintImage={state.image}
        visibility={visibility}
        selectedSymbolId={selectedSymbolId}
        canEdit={canEdit}
        editDisabled={editBlocked}
        onSelectSymbol={selectSymbol}
        onMoveSymbol={moveSymbol}
      />

      <WorkspacePanel title="Device inspector" className="studio-editor-inspector"><LayoutSymbolEditor
        geometry={geometry}
        selectedSymbolId={selectedSymbolId}
        canEdit={canEdit}
        disabled={editBlocked}
        onSelectSymbol={selectSymbol}
        onGeometryChange={replaceDraft}
      /></WorkspacePanel>
      </div>
      </ViewportFrame>

      {roleAllowsEditing && !dirty && !busy && saveState.status === 'idle' && (
        <CircuitPlanningPanel key={`circuit:${serverLayout.id}`} layout={serverLayout} record={route}
          onPreview={setCircuitPreview} onSaved={(saved) => { setCircuitPreview(null); setRoute(saved) }} />
      )}
      {roleAllowsEditing && dirty && <p role="note">Save or discard device moves before planning wiring. Routes use the saved positions.</p>}

      <section className="layout-accessible-summary" aria-labelledby="layout-summary-title">
        <h2 id="layout-summary-title">Layout summary</h2>
        <p>{geometry.floor.name}, layout version {serverLayout.version_number}. {dirty ? 'Unsaved symbol positions are shown.' : 'Saved symbol positions are shown.'}</p>
        <ul>
          <li>{counts.walls} walls</li><li>{counts.rooms} rooms</li>
          <li>{counts.symbols} symbols</li><li>{counts.routes} route previews</li>
          <li>Blueprint {state.image ? 'available' : 'unavailable'}</li>
        </ul>
        <p>{Object.entries(visibility).map(([key, visible]) => `${LAYOUT_LAYER_LABELS[key]} ${visible ? 'visible' : 'hidden'}`).join(' · ')}</p>
      </section>

      <div className="layout-symbol-legend" aria-label="Canonical symbol provenance legend">
        <span><i className="is-detected" aria-hidden="true" />D · Confirmed AI detection</span>
        <span><i className="is-manual" aria-hidden="true" />M · Manually added symbol</span>
        <span><i className="is-route" aria-hidden="true" />Dashed · Stored route preview</span>
      </div>
    </article>
  )
}
