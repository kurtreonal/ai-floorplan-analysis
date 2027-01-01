// The plan editor. What it does lives in usePlanEditor; this page only lays its parts out.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { NotificationCenter } from '../../components/NotificationCenter.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Loading, PageLoading } from '../../components/ui/loading.jsx'
import { usualWidth, USUAL_SIZES } from '../../geometry/openings.js'
import { getProjectHref } from '../../routes/projectRoutes.js'
import { BOMPanel } from '../estimation/BOMPanel.jsx'
import { useProjectMessages } from '../messages/projectMessagesContext.js'
import { AddLayoutDialog, PlanLayoutDialog, RenameDialog } from '../projects/PlanDialogs.jsx'
import { planName } from '../projects/planDetails.js'
import { PlanCanvas } from './PlanCanvas.jsx'
import { describeReviewSymbol } from './devicePresentation.js'
import { EditorDialogs } from './editor/EditorDialogs.jsx'
import { EditorSide } from './editor/EditorSide.jsx'
import { DeviceFlyout, EditorToolBar, LayersFlyout, OpeningFlyout, WireFlyout } from './editor/EditorToolBar.jsx'
import { EditorTopBar } from './editor/EditorTopBar.jsx'
import { leftOut, placeable, quickChoices } from './editor/deviceChoices.js'
import { adminOf, scaleTask, whatNow } from './editor/editorWords.js'
import { FurnitureFlyout } from './editor/FurnitureFlyout.jsx'
import { passagesOf, routeToPanel } from './editor/planTodo.js'
import { isPowerPanelName } from './homerunRoutes.js'
import { usePlanEditor } from './editor/usePlanEditor.js'
import { ScalePanel } from './ScalePanel.jsx'
import { LAMPS_ON } from '../viewer-3d/lamps.js'

const DraftRoomPreview = lazy(() => import('./DraftRoomPreview.jsx').then(module => ({ default: module.DraftRoomPreview })))
const FLYOUTS = { opening: 'opening', 'place-device': 'devices', wire: 'wire', furniture: 'furniture' }

/** What just happened, for a few seconds. A problem stays until something else happens. */
function useNotice(saveState) {
  const [past, setPast] = useState(null), { status, message } = saveState, wrong = status === 'error'
  useEffect(() => {
    if (!message || wrong || status === 'saving') return
    const timer = setTimeout(() => setPast(saveState), 6000)
    return () => clearTimeout(timer)
  }, [saveState, message, status, wrong])
  return message && past !== saveState ? { text: message, wrong } : null
}

function PlanEditor({ editor, projectId, projectFloorId, floorPlanId, session }) {
  const { canEdit, state, draft, presentations, submission, selected, selectedEntity, toCheck, unsaved, saveState, view, setView, tool, setTool, layers, scalePanel, setScalePanel } = editor
  const { record, project, plan } = state, { source_plane: plane, observed_routes: observed } = record.candidate.payload, context = record.routing_context, designer = session?.user?.role === 'DESIGNER', sizes = context?.opening_defaults || USUAL_SIZES
  const [flyout, setFlyout] = useState(null), [dialog, setDialog] = useState(null), [bill, setBill] = useState(false), [picked, setPicked] = useState([]), [joining, setJoining] = useState(null), [opened3d, setOpened3d] = useState(view === '3d')
  const [solid, setSolid] = useState({ fullWalls: false, clearWalls: false, night: true, lights: LAMPS_ON, roof: false, furniture: true }), [inside, setInside] = useState(null)
  const viewer = useRef(null), prices = useRef(null), messages = useProjectMessages(), notice = useNotice(saveState)
  if (view === '3d' && !opened3d) setOpened3d(true)

  const busy = saveState.status === 'saving', review = record.review?.revision_number || 0, sent = submission.submission, answered = ['submitted', 'approved'].includes(sent?.status)
  const choices = placeable(state.legends, editor.availableLegendIds), asks = new Set(toCheck.map(symbol => symbol.id))
  // Everything that waits for an answer, in the order the bar at the top goes through it.
  const open = [...toCheck.map(({ id }) => ({ kind: 'symbol', id })), ...(draft.proposals || []).map(({ id }) => ({ kind: 'proposal', id }))], at = open.findIndex(item => item.id === selectedEntity?.id)
  // Many ways lead to a panel, so none of them is the way of the panel itself.
  const from = selected?.kind === 'symbol' && selectedEntity && !editor.multiple && presentations[selectedEntity.id]?.family !== 'panel' ? selectedEntity.id : null, route = useMemo(() => from ? routeToPanel({ draft, presentations, id: from }) : null, [draft, presentations, from])
  const otherFloors = editor.studioBOM?.planning?.other_floors, passages = useMemo(() => passagesOf(draft, presentations, otherFloors), [draft, presentations, otherFloors])
  // The saved version is sent as it is, unless it was already sent or something changed since.
  const saveFirst = unsaved || !review || sent?.revision_number === review && sent.status !== 'not_submitted'
  const showOpen = () => editor.locateItem(open[(at + 1) % open.length])
  const warning = editor.staleRoomsWarning && canEdit ? { text: 'You moved a wall, so the rooms the software found may not fit any more.', action: { label: 'Remove those rooms', onClick: editor.excludeStaleRooms } } : null

  const others = project && plan ? leftOut(state.legends, editor.otherLegendLayouts) : [], kinds = quickChoices({ choices, others, draft, picked }), ready = kinds.find(item => !item.layout)
  function choose(next) {
    // The first device is ready to place at once, so one click on the plan is enough.
    if (next === 'place-device' && !editor.placementLegendId && ready) editor.setPlacementLegendId(String(ready.id))
    setTool(next); setFlyout(FLYOUTS[next] || null)
  }
  function placeKind(id) { editor.setPlacementLegendId(id); if (!FLYOUTS[tool]) choose('place-device') }
  // A type the plan leaves out asks first: adding its layout type also changes what the material list counts.
  function chooseKind(item) { if (item.layout) setJoining(item); else placeKind(String(item.id)) }
  // The homeruns wait for a panel: the next click on the plan places it.
  function placePanel() {
    const item = [...choices, ...others].find(kind => isPowerPanelName(kind.name))
    if (!item) setDialog('find')
    else if (item.layout) setJoining(item)
    else { lookedUp(String(item.id)); editor.setPlacementLegendId(String(item.id)); setTool('place-device'); setFlyout(FLYOUTS['place-device']) }
  }
  function lookedUp(id) { setPicked(current => [...current.filter(item => item !== id), id]) }
  // The types arrive with the material list, which can be later than the click on the tool.
  const placing = editor.placementLegendId || (tool === 'place-device' && ready ? String(ready.id) : '')
  const placement = placing ? describeReviewSymbol({ id: 'placement', symbol_legend_id: Number(placing), center: { x: 0, y: 0 } }, record, state.legends) : null
  function placeDevice(center) {
    if (!canEdit || busy || !placing) return
    const id = editor.nextDeviceId()
    editor.pushDraft({ ...draft, symbols: [...draft.symbols, { id, center, disposition: 'added', symbol_legend_id: Number(placing) }] })
    editor.setSelected({ kind: 'symbol', id })
  }
  // Furniture stands on the plan in its real size, so an estimated scale is not enough.
  const furnitureTask = context?.pixels_per_meter > 0 && !context.estimated ? null : scaleTask(context || {})
  function chooseFurniture(kind, event) {
    const page = event.currentTarget.closest('.plan-editor')
    editor.setNewFurniture({ kind })
    // On a phone the list covers the plan. The plan gets the keys: the arrows, Enter, R and Esc.
    if (page.clientWidth <= 900) setFlyout(null)
    page.querySelector('[data-plan]:not([hidden] *), [data-viewer-3d]:not([hidden] *)')?.focus({ preventScroll: true })
  }
  // The card of what someone picks takes the place of the scale settings.
  function select(item, event) { if (item) setScalePanel(null); editor.selectItem(item, event) }
  async function changeView(next) {
    if (next === view) return
    if (next === '2d') await viewer.current?.leave?.()
    setView(next); setFlyout(null)
  }
  async function send(note) {
    const saved = saveFirst ? await editor.saveReview() : record
    if (!saved) throw new Error('The plan could not be saved, so it was not sent. Try again.')
    await submission.send(saved, note)
  }
  const menu = [
    [{ label: `Instructions from ${adminOf(sent)}`, onSelect: () => setDialog('instructions') }, { label: 'Messages', onSelect: () => messages?.open({ id: Number(projectId), name: project?.name }) }],
    [canEdit && { label: 'Rename this plan', onSelect: () => setDialog('rename') }, { label: 'What the plan shows', onSelect: () => setDialog('layout') }, { label: 'Scale and heights', onSelect: () => editor.openScale('scale') }, canEdit && { label: 'Material choices', onSelect: () => { setScalePanel(null); editor.openMaterialDefaults() } }, { label: 'Paper for printing', onSelect: () => editor.openScale('layout') }].filter(Boolean),
    ...(view === '3d' ? [[{ label: 'Save as a picture', onSelect: () => viewer.current?.picture() }, { label: 'How to move in 3D', onSelect: () => setDialog('move3d') }]] : []),
    [{ label: 'Full screen', onSelect: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}) } }, { label: 'About this plan', onSelect: () => setDialog('about') }, { label: 'Help with this screen', onSelect: () => setDialog('help') }, { label: 'Keyboard shortcuts', onSelect: () => setDialog('keys') }, { label: 'Main menu', onSelect: () => document.querySelector('[data-main-menu]')?.click() }],
  ]
  const reload = () => { editor.reloadPlan(); editor.setScaleRevision(current => current + 1) }

  // Menus and dialogs open at the end of the page. They stay on light paper too, like the drawing.
  useEffect(() => { document.body.dataset.theme = 'light'; return () => { delete document.body.dataset.theme } }, [])

  return <div data-theme="light" className="plan-editor @container/ed relative h-dvh min-h-155 overflow-hidden bg-[#fafbfc] text-base text-foreground [container-type:size]">
    <div inert={bill || undefined} className="contents">
      <div hidden={view !== '2d'} className="absolute inset-0"><PlanCanvas active={view === '2d'} image={state.image} width={plane.width_pixels} height={plane.height_pixels} draft={draft}
        selected={editor.focusWiring && !editor.repairPlacement ? { ...editor.effectiveSelection, repairPointIndex: editor.repairEndpoint } : editor.effectiveSelection} focusRequest={editor.viewportFocus} onSelect={select}
        layers={layers} tool={tool} editingSession={editor.editingSession} notice={notice} warning={warning} asks={asks} route={route} passages={passages} onToolChange={setTool} presentations={presentations} blueprintOpacity={editor.blueprintOpacity}
        analysisRegion={editor.analysisRegion} onAnalysisRegionChange={region => { editor.setAnalysisRegion(region); if (region && tool === 'region') { setTool('select'); setScalePanel('view') } }}
        onAddWall={canEdit ? editor.handleAddWall : undefined} onUpdateWall={canEdit ? editor.handleUpdateWall : undefined} onDeleteWall={canEdit ? editor.handleDeleteWall : undefined} onAddRoom={canEdit ? editor.addRoom : undefined} onUpdateRoom={canEdit ? editor.updateRoom : undefined}
        newOpening={{ kind: editor.openingKind, width: usualWidth(editor.openingKind, sizes) }} onAddOpening={canEdit ? editor.addOpening : undefined} onUpdateOpening={canEdit ? editor.updateOpening : undefined} onDeleteOpening={canEdit ? editor.removeOpening : undefined}
        newFurniture={editor.newFurniture} furnitureScale={context?.pixels_per_meter} furnitureTask={furnitureTask} onAddFurniture={canEdit ? editor.addFurniture : undefined} onUpdateFurniture={canEdit ? editor.updateFurniture : undefined} onTurnFurniture={canEdit ? editor.turnFurniture : undefined} onDeleteFurniture={canEdit ? editor.removeFurniture : undefined}
        onUpdateSymbol={canEdit ? editor.updateSymbol : undefined} onDeleteSymbol={canEdit ? editor.removeSymbol : undefined} onMoveWirePoint={canEdit ? editor.moveWirePoint : undefined} onAddWire={canEdit ? editor.handleAddWire : undefined}
        scaleMeters={context?.pixels_per_meter ?? null} sheetModel={editor.sheetModel} sheetContext={context} onOpenScale={editor.openScale} scalePanelOpen={Boolean(scalePanel)} checkWiring={editor.lists === 'wiring'} sourceSegments={observed?.segments || []}
        savedRuler={context?.measured_ruler} rulerStatus={editor.rulerStatus} onApplyRuler={editor.applyRuler} canSaveRuler={designer && !busy} wallUnit={editor.preferences.units === 'imperial' ? 'ft' : 'm'}
        placementPresentation={placement}
        onPlaceDevice={placeDevice}
        drawingWireMethod={editor.drawingWireMethod} onDrawingPendingChange={editor.setDrawingPending} onPointerChange={editor.notePointer}/></div>
      {opened3d && <div hidden={view !== '3d'} className="absolute inset-0"><Suspense fallback={<Loading label="Opening the 3D view…" className="absolute inset-0 grid place-content-center"/>}>
        <DraftRoomPreview controls={viewer} active={view === '3d'} draft={draft} layers={layers} width={plane.width_pixels} height={plane.height_pixels} projectId={projectId} bom={editor.studioBOM} productOverrides={editor.productPreview?.scope === editor.legendScope ? editor.productPreview.products : undefined}
          solid={solid} onSolid={setSolid} notice={notice} warning={warning} asks={asks} route={route} inside={inside} onLeaveRoom={() => setInside(null)} routingContext={context} presentations={presentations} selected={editor.effectiveSelection} focusRequest={editor.viewportFocus} onSelect={select}
          onUpdateSymbol={canEdit ? editor.updateSymbol : undefined} onMoveWirePoint={canEdit ? editor.moveWirePoint : undefined} onAddWire={canEdit ? editor.handleAddWire : undefined} onAddWall={canEdit ? editor.handleAddWall : undefined}
          newFurniture={editor.newFurniture} furnitureTask={furnitureTask} onAddFurniture={canEdit ? editor.addFurniture : undefined} onUpdateFurniture={canEdit ? editor.updateFurniture : undefined} onTurnFurniture={canEdit ? editor.turnFurniture : undefined} onDeleteFurniture={canEdit ? editor.removeFurniture : undefined}
          placement={placement} onPlaceDevice={placeDevice} onOpenScale={editor.openScale} scalePanelOpen={Boolean(scalePanel)} navigationMode={view === '3d' ? tool : 'select'} onToolChange={setTool} editingSession={editor.editingSession} onDrawingPendingChange={editor.setDrawingPending} drawingWireMethod={editor.drawingWireMethod} drawingDisabled={!canEdit || busy}/>
      </Suspense></div>}

      <EditorTopBar drawing={editor.drawingPending} project={{ name: project?.name || 'Project', href: getProjectHref(projectId) }} planName={plan ? planName(plan) : 'Plan'} menu={menu} bell={<NotificationCenter role={session?.user?.role}/>}
        now={whatNow({ submission: sent, unsaved, toCheck: toCheck.length, suggested: draft.proposals?.length, devices: draft.symbols.filter(symbol => symbol.disposition !== 'rejected').length, instructions: project?.designer_instructions, canEdit })} next={at >= 0} onNext={showOpen} onAbout={setDialog}
        view={view} onView={changeView} canUndo={canEdit && editor.historyIndex > 0} canRedo={canEdit && editor.historyIndex < editor.history.length - 1} onUndo={editor.handleUndo} onRedo={editor.handleRedo}
        canEdit={canEdit} saved={Boolean(record.review) && !unsaved} saving={busy} kept={editor.autoSaved} onSave={editor.saveReview} canSend={canEdit && (unsaved || !answered)} onSend={() => setDialog(toCheck.length ? 'missing' : 'send')}/>
      <EditorToolBar view={view} tool={tool} onTool={choose} layersOpen={flyout === 'layers'} onLayers={() => setFlyout(flyout === 'layers' ? null : 'layers')} canEdit={canEdit} disabled={busy || editor.drawingPending}/>
      {flyout === 'layers' ? <LayersFlyout view={view} layers={layers} onLayers={editor.setLayers} solid={solid} onSolid={setSolid} strength={editor.blueprintOpacity} onStrength={editor.setBlueprintOpacity} onClose={() => setFlyout(null)}/>
        : flyout === 'devices' && tool === 'place-device' ? <DeviceFlyout kinds={kinds} value={placing} onChoose={chooseKind} onFind={() => setDialog('find')} onSuggest={() => { choose('select'); setDialog('suggest') }} onClose={() => setFlyout(null)}/>
          : flyout === 'opening' && tool === 'opening' ? <OpeningFlyout kind={editor.openingKind} sizes={sizes} onKind={editor.setOpeningKind} onClose={() => setFlyout(null)}/>
          : flyout === 'furniture' && tool === 'furniture' ? <FurnitureFlyout value={editor.newFurniture?.kind} task={furnitureTask} onTask={() => editor.openScale(furnitureTask.action)} onChoose={chooseFurniture} onClose={() => setFlyout(null)}/>
          : flyout === 'wire' && tool === 'wire' && <WireFlyout place={editor.drawingWireMethod} onPlace={editor.setDrawingWireMethod} onClose={() => setFlyout(null)}/>}
      <EditorSide editor={editor} projectId={projectId} floorPlanId={floorPlanId} moving={tool === 'move'} onMove={() => setTool(tool === 'move' ? 'select' : 'move')} onLookInside={room => { setInside({ id: room.id }); changeView('3d') }}
        onPrices={() => setBill(true)} onDownload={() => prices.current?.download()} onUpload={() => { setBill(true); prices.current?.upload() }} onLayoutTypes={() => setDialog('layout')} onSuggest={() => setDialog('suggest')} onPlacePanel={placePanel}/>
      <ScalePanel key={record.candidate_run_id} open={Boolean(scalePanel)} section={scalePanel} draft={draft} onOpenChange={open => setScalePanel(open ? 'scale' : null)} model={editor.sheetModel} context={context} canSave={designer && !busy} onUseRuler={editor.openRuler} onSelectArea={editor.selectPlanArea}
        record={record} region={editor.analysisRegion} onRegionChange={editor.setAnalysisRegion} onFreezeRegion={() => setTool('select')} projectId={projectId} projectFloorId={projectFloorId} floorPlanId={floorPlanId} unsaved={unsaved} onSaveDraft={editor.saveReview}/>
    </div>

    {/* It stays here while it is closed: it works out the material list of the whole editor. */}
    <section id="plan-bom" aria-label="Plan estimation" hidden={!bill} className="absolute inset-0 z-20 overflow-auto bg-background px-7 py-5 phone:px-3">
      <Button variant="outline" className="mb-3" onClick={() => setBill(false)}>Back to the plan</Button>
      <BOMPanel actions={prices} projectId={projectId} floorPlanId={floorPlanId} processingJobId={record.processing_job_id} onBOMChange={editor.updateStudioBOM} onEditProduct={(item, field) => { setBill(false); editor.openProduct(item, field) }} onEditWorkspaceMaterials={field => { setBill(false); editor.openMaterialDefaults(field) }} designer={designer} unsaved={unsaved} draftPreview={editor.bomPreview}
        onUseRuler={() => { setBill(false); editor.openRuler() }} onEditScale={(...scale) => { setBill(false); editor.openScale(...scale) }} refreshKey={`${review}:${editor.scaleRevision}`}/>
    </section>

    <EditorDialogs open={dialog} setOpen={setDialog} editor={editor} choices={choices} others={others} version={saveFirst ? review + 1 : review} onSend={send} onShowOpen={showOpen} returnTo="plan-menu" onChoose={item => { lookedUp(String(item.id)); chooseKind(item) }}/>
    {joining && <AddLayoutDialog project={project} plan={plan} layout={joining.layout} device={joining.displayName} returnTo="find-device" onSaved={() => { reload(); lookedUp(String(joining.id)); placeKind(String(joining.id)) }} onClose={() => setJoining(null)}/>}
    {dialog === 'rename' && plan && <RenameDialog projectId={projectId} plan={plan} returnTo="plan-menu" onSaved={reload} onClose={() => setDialog(null)}/>}
    {dialog === 'layout' && plan && project && <PlanLayoutDialog project={project} plan={plan} canEdit={canEdit} returnTo="plan-menu" onSaved={reload} onClose={() => setDialog(null)}/>}
  </div>
}

export function PlanEditorPage(props) {
  const editor = usePlanEditor(props), { status, error } = editor.state
  if (status === 'loading') return <PageLoading label="Opening the plan…" className="min-h-dvh"/>
  if (status === 'error') return <section className="grid min-h-dvh place-content-center gap-4 p-6 text-center"><h1 className="m-0 text-2xl font-semibold">The plan could not be opened</h1><p role="alert" className="m-0">{error}</p><Button asChild variant="outline" className="justify-self-center"><a href={getProjectHref(props.projectId)}>Back to the project</a></Button></section>
  return <PlanEditor editor={editor} {...props}/>
}
