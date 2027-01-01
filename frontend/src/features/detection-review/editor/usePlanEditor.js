import {selectionItems,toggleSelection,liveSelection,listOf} from '../workspaceSelection.js'
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import {listFloorPlans} from '../../../api/floorPlans.js'
import {fetchProject} from '../../../api/projects.js'
import { useUserPreferences } from '../../settings/useUserPreferences.js'

import {
  PlanInterpretationApiError,
  fetchPlanInterpretation,
  savePlanReview,
  fetchWorkingCopy,
} from '../../../api/planInterpretation.js'
import {usePlanMeasurements} from '../usePlanMeasurements.js'
import { fetchReviewImage } from '../../../api/reviewImages.js'
import { fetchSymbolLegends } from '../../../api/symbolLegends.js'
import { wiringSavePayload } from '../observedWiringDraft.js'
import { withWiringMethod } from '../wireDrawing.js'
import { predominantWireMethod } from '../wireAssignments.js'
import { connectTouchingWireEndpoints, detachDevice, moveConnectedDevice, moveConnectedWirePoint } from '../deviceConnections.js'
import { clampDevicePoint, describeReviewSymbol, updateRelatedSymbols, reviewGeometryPayload } from '../devicePresentation.js'
import { addConnectedWall, moveConnectedWall, deleteConnectedWall } from '../wallDrawing.js'
import { acceptOpenings, answeredOpenings } from '../openingSuggestions.js'
import { acceptProposals, placementQuestion, removeProposals } from '../placementProposals.js'
import { pastedDevice, useDeviceClipboard } from '../useDeviceClipboard.js'
import { changed, copyOf, fullTurn } from '../../furniture/placing.js'
import {saveMaterialSelection} from '../../../api/materialSelection.js'
import { updateWireNetwork } from '../wireJunctions.js'
import { commitWiringPath } from '../connectedWiring.js'
import { goesThrough, routeKey, withoutSuggestions, withRoutes } from '../homerunRoutes.js'

import { decodeImage, EXPERIMENTAL_SYMBOL_PROVIDERS, errorMessage, initialDraft, nextManualId } from './planDraft.js'
import { detectorScores } from '../deviceScores.js'
import { devicesToCheck } from './planTodo.js'
import { usableCopy, useAutoSave } from './useAutoSave.js'
import { useHomerunRoutes } from './useHomerunRoutes.js'
import { usePlanSubmission } from './usePlanSubmission.js'

const presentationsOf = (symbols, record, legends) => Object.fromEntries(symbols.map(symbol => [symbol.id, describeReviewSymbol(symbol, record, legends)]))

export function usePlanEditor({ projectId, projectFloorId, floorPlanId, processingJobId, session,measurementAction,measurementTarget,measurementTargets=[] }) {
  const canEdit = session?.user?.role === 'DESIGNER'
  const [state, setState] = useState({ status: 'loading', record: null, image: null, legends: [], error: null })
  const [draft, setDraft] = useState(null)
  const [studioSnapshot,setStudioSnapshot]=useState(null)
  const [productPreview,setProductPreview]=useState(null)
  const [legendAvailability,setLegendAvailability]=useState(null)
  const legendScope=`${floorPlanId}:${processingJobId}`
  const studioBOM=studioSnapshot?.scope===legendScope?studioSnapshot.bom:null
  const updateStudioBOM=useCallback(bom=>{
    if(bom){
      setStudioSnapshot({scope:legendScope,bom})
      setProductPreview(current=>current?.scope===legendScope && bom.planning?.material_selection_revision>=current.version ? null : current)
    }
    const ids=bom?.planning?.allowed_symbol_legend_ids
    if(Array.isArray(ids))setLegendAvailability(current=>current?.scope===legendScope && current.ids===ids?current:{scope:legendScope,ids})
  },[legendScope])
  const availableLegendIds=studioBOM?.planning?.allowed_symbol_legend_ids || (legendAvailability?.scope===legendScope?legendAvailability.ids:[])
  const otherLegendLayouts=studioBOM?.planning?.other_symbol_legend_layouts
  const [selected, setSelected] = useState(measurementTarget && ['wire-height','device-height','wiring'].includes(measurementAction) ? {kind:measurementAction==='device-height'?'symbol':'wiring',id:measurementTarget}:null)
  const [viewportFocus, setViewportFocus] = useState(null)
  const routeProduct=measurementAction?.startsWith('product')?measurementTarget:null
  const routeField=measurementAction?.startsWith('product-')?measurementAction.slice(8):undefined
  const [productSelection,setProductSelection]=useState({request:routeProduct,id:routeProduct,field:routeField})
  const productField=productSelection.request===routeProduct?productSelection.field:routeField
  const productId=productSelection.request===routeProduct?productSelection.id:routeProduct
  const routeMaterialField={'material-wire':'wire-product','material-wire-length':'wire-length','material-conduit-length':'conduit-length','material-conductor-count':'conductor-count'}[measurementAction]
  const [materialFocus,setMaterialFocus]=useState({request:measurementAction,field:routeMaterialField})
  const materialField=materialFocus.request===measurementAction?materialFocus.field:routeMaterialField
  const productItem=draft?.symbols.find(s=>s.id===productId) || draft?.wirings.find(w=>w.id===productId)
  const productKind=draft?.symbols.some(s=>s.id===productId)?'symbol':'wiring'
  const effectiveSelection=productItem?{kind:productKind,id:productId,...(productSelection.ids?{items:selectionItems(selected)}:{})}:selected
  const batchItems=selectionItems(selected)
  const multiple=batchItems.length>1
  const productTargets=productSelection.request===routeProduct && productSelection.ids
    ? draft?.[`${productKind}s`]?.filter(item=>productSelection.ids.includes(item.id) && item.disposition!=='rejected') : undefined
  function handleProductSaved(details){
    if(details?.product){
      const product=details.product
      const preview={material_id:product.id,material_name:product.name,material_code:product.code,brand:product.brand,unit:product.unit,
        unit_price:product.unit_price,currency:product.currency,client_product_name:null,client_price_only:false,
        product_identity:{material_id:product.id,code:product.code,brand:product.brand}}
      setProductPreview(current=>({scope:legendScope,version:details.version,products:{...(current?.scope===legendScope?current.products:{}),...Object.fromEntries(details.ids.map(id=>[id,preview]))}}))
    }
    setScaleRevision(n=>n+1)
    setSaveState({status:'idle',message:'Product saved. The BOM refreshes automatically.'})
  }
  function closeProduct(){if(productItem && !productSelection.ids)setSelected({kind:productKind,id:productItem.id});setProductSelection({request:routeProduct,id:null})}
  function closeMaterialDefaults(){setMaterialFocus({request:measurementAction,field:null})}
  function openProduct(item,field){
    if(drawingPending)return
    setSelected(item);closeMaterialDefaults()
    setProductSelection({request:routeProduct,id:item.id,field})
  }
  function openBatchProduct(items,kind){
    if(drawingPending || !items.length)return
    closeMaterialDefaults()
    setProductSelection({request:routeProduct,id:items[0].id,ids:items.map(item=>item.id),kind})
  }
  function openMaterialDefaults(field='wire-product'){
    if(drawingPending)return
    closeProduct();setMaterialFocus({request:measurementAction,field})
  }
  async function savePlanMaterials(settings){
    if(!studioBOM?.planning)return
    setSaveState({status:'pricing',message:'Applying material settings…'})
    try{await saveMaterialSelection(projectId,{floorPlanId,requestId:crypto.randomUUID(),expectedVersion:studioBOM.planning.material_selection_revision || 0,settings});setScaleRevision(n=>n+1);closeMaterialDefaults();setSaveState({status:'idle',message:'Material settings saved. BOM updated.'})}
    catch(error){setSaveState({status:'error',message:error.message})}
  }
  const [saveState, setSaveState] = useState({ status: 'idle', message: null })
  const [rulerStatus,setRulerStatus] = useState({status:'idle',message:null})
  const [scaleRevision,setScaleRevision] = useState(0)
  const measurements=usePlanMeasurements(projectId,floorPlanId,processingJobId)
  const rulerRequest = useRef(null)
  // Which list is open in the card on the right: null, 'items' or 'materials'.
  const [view, setView] = useState('2d')
  const { preferences } = useUserPreferences()
  const submission = usePlanSubmission(projectId, floorPlanId)
  const [layers, setLayers] = useState(() => ({ walls: preferences.walls, openings: true, rooms: true, symbols: preferences.symbols, names: false, dimensions: true, furniture: true, wirings: preferences.wiring, source: preferences.blueprint }))
  // A started wall, room or distance ends when another tool is taken.
  const [tool, setToolName] = useState('select'), [editingSession, setEditingSession] = useState(0)
  const setTool = useCallback(next => { setToolName(next); setEditingSession(value => value + 1) }, [])
  const [placementLegendId, setPlacementLegendId] = useState('')
  const [openingKind, setOpeningKind] = useState('door')
  // The piece that the next click places: { kind }.
  const [newFurniture, setNewFurniture] = useState(null)
  const [chosenWireMethod, setDrawingWireMethod] = useState(null)
  const drawingWireMethod = chosenWireMethod ?? predominantWireMethod(draft?.wirings)
  const [drawingPending,setDrawingPending] = useState(false)
  const [analysisRegion, setAnalysisRegion] = useState(null)
  const navigationPanel=['view','scale','heights'].includes(measurementAction) ? measurementAction:null
  const [measurementPanel,setMeasurementPanel]=useState({action:measurementAction,panel:navigationPanel})
  const scalePanel=measurementPanel && typeof measurementPanel==='object' ? measurementPanel.action===measurementAction ? measurementPanel.panel:navigationPanel : measurementPanel ?? navigationPanel
  const setScalePanel=panel=>setMeasurementPanel({action:measurementAction,panel})
  const measurementFocus=measurementPanel?.focus || {kind:measurementAction,target:measurementTarget}
  // Links to the wires or the devices of a plan open that list.
  const linkedList=measurementTarget ? null : {wiring:'wiring',devices:'symbol'}[measurementAction] ?? null
  const [listState,setListState]=useState({action:measurementAction,open:linkedList})
  // Which list is open: symbol, wiring, wall, room, materials or none. A link to the wiring opens it once.
  const lists=listState.action!==measurementAction && linkedList ? linkedList : listState.open
  const setLists=open=>setListState({action:measurementAction,open})
  const [blueprintOpacity, setBlueprintOpacity] = useState(1.0)
  const [history, setHistory] = useState([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const pastePointer = useRef(null)
  const notePointer = useCallback(point => { pastePointer.current=point },[])
  const placementCanvas = useRef(null)
  const staleRoomsWarning = Boolean(draft && history[0]
    && draft.rooms.some(room => room.id.startsWith('room-') && room.disposition !== 'rejected')
    && JSON.stringify(draft.walls) !== JSON.stringify(history[0].walls))

  useEffect(()=>()=>rulerRequest.current?.abort(),[floorPlanId,processingJobId])

  async function applyRuler(measuredRuler) {
    if(session?.user?.role!=='DESIGNER' || rulerStatus.status==='saving')return
    const record=state.record
    const controller=new AbortController()
    rulerRequest.current=controller
    setRulerStatus({status:'saving',message:null})
    let saved=false
    try {
      const result=await measurements.save({measurement_method:'reference',reference:measuredRuler})
      if(!result)throw new Error('Reference could not be saved')
      saved=true
      const updated=await fetchPlanInterpretation(floorPlanId,{processingJobId,signal:controller.signal})
      if(controller.signal.aborted)return
      // Refresh measurement context only: never replace unsaved geometry/history.
      setState(current=>current.record?.processing_job_id===record.processing_job_id
        ? {...current,record:{...current.record,routing_context:updated.routing_context}}:current)
      setScaleRevision(value=>value+1)
      setLayers(current=>({...current,dimensions:true}))
      setRulerStatus({status:'saved',message:'Ruler scale saved. BOM is recalculating.'})
    } catch(error) {
      if(controller.signal.aborted)return
      if(error.status===401)window.location.replace('#/signin?reason=session-expired')
      setRulerStatus({status:'error',message:saved
        ? 'Scale saved, but the view could not refresh. Reload to see updated measurements.'
        : 'Ruler scale could not be saved. Please retry.'})
    }
  }

  async function saveSheet(displayOnly=false,automatic=false) {
    const job=state.record?.processing_job_id
    const saved=await measurements.save({}, {displayOnly,automatic})
    if(!saved)return
    // Display framing never invalidates takeoff or applies pending source edits.
    if(displayOnly)return
    // The write response is the authoritative context; another fetch must not
    // leave the panel and 3D on different revisions after a successful save.
    setState(current=>current.record?.processing_job_id===job
      ? {...current,record:{...current.record,routing_context:{...current.record.routing_context,
        ...saved.effective_measurement,floor_elevation_meters:saved.floor_elevation_meters}}}:current)
    setScaleRevision(value=>value+1)
  }
  const sheetModel={...measurements,onSave:()=>saveSheet(),onSaveDisplay:()=>saveSheet(true),onAutomatic:()=>saveSheet(false,true)}

  // The name and the layout type are saved outside the drawing, so the drawing in hand stays as it is.
  async function reloadPlan() {
    const [project,plans]=await Promise.all([fetchProject(projectId).catch(()=>null),listFloorPlans(projectId).catch(()=>[])])
    setState(current=>({...current,plansElsewhere:plans.some(plan=>plan.project_floor_id!==projectFloorId),project:project || current.project,plan:plans.find(plan=>plan.id===floorPlanId) || current.plan}))
  }
  function openRuler() {
    if(drawingPending){setSaveState({status:'error',message:'Finish or cancel the wiring path before using the ruler.'});return}
    setScalePanel(null);setView('2d');setTool('ruler')
  }
  function openScale(section='scale',target,targets=[]) {
    if(drawingPending){setSaveState({status:'error',message:'Finish the current wire with Done or Enter before opening another setting.'});return}
    if(['wire-height','device-height'].includes(section) && target){
      setMeasurementPanel({action:measurementAction,panel:null,focus:{kind:section,target,targets}})
      selectItem({kind:section==='device-height'?'symbol':'wiring',id:target});setView('2d');setTool('select')
      requestAnimationFrame(()=>{const input=document.querySelector(section==='wire-height'?'[data-wire-height]':'[data-device-height]');input?.focus({preventScroll:true});input?.scrollIntoView({block:'nearest'})})
      return
    }
    if(section==='wiring' && target){
      const wire=draft?.wirings.find(w=>w.id===target)
      const knownPlacement=wire?.installation_method && wire.installation_method!=='unknown'
      const occupied=new Set([...(wire?.device_attachments || []).filter(a=>draft.symbols.some(s=>s.id===a.symbol_id && s.disposition!=='rejected')),...(wire?.junction_attachments || [])].map(a=>a.point_index))
      const endpoint=wire ? [0,wire.points.length-1].find(index=>!occupied.has(index) && !(index && goesThrough(wire,draft.symbols))):null
      setMeasurementPanel({action:measurementAction,panel:null,focus:{kind:'wiring',target}})
      setView('2d');setTool('select');selectItem({kind:'wiring',id:target})
      requestAnimationFrame(()=>{
        const field=document.querySelector(!knownPlacement?'[data-wire-placement]':endpoint!=null?`[data-wire-connection="${endpoint}"]`:'[data-connection-defaults]')
        field?.focus({preventScroll:true});field?.scrollIntoView({block:'nearest'})
      })
      return
    }
    if(section==='wiring'){setScalePanel(null);setView('2d');setTool('select');setLists('wiring');return}
    setTool('select');setScalePanel(section)
  }
  function selectPlanArea() {
    if(drawingPending)return
    setScalePanel(null);setView('2d');setTool('region')
  }
  async function useConnectionDefaults(){
    if(!studioBOM?.planning || saveState.status==='assuming' || !canEdit)return
    setSaveState({status:'assuming',message:'Applying connection defaults…'})
    try{
      await saveMaterialSelection(projectId,{floorPlanId,expectedVersion:studioBOM.planning.material_selection_revision || 0,
        requestId:crypto.randomUUID(),settings:{...studioBOM.planning.material_selection,assumeConnections:true}})
      setScaleRevision(n=>n+1)
      setSaveState({status:'idle',message:'Connection defaults applied. BOM updated.'})
    }catch(error){setSaveState({status:'error',message:error.message})}
  }

  const presentations = useMemo(() => draft && state.record
    ? presentationsOf([...draft.symbols, ...(draft.proposals || [])], state.record, state.legends) : {},
  [draft, state.record, state.legends])
  // While the plan is being saved the server works the routes out itself.
  const { begin: beginRoutes, ...homeruns } = useHomerunRoutes({ enabled: canEdit && state.status === 'ready' && saveState.status !== 'saving', floorPlanId, runId: state.record?.candidate_run_id, draft, presentations, onAnswer: showRoutes })
  const savedBaseline = useMemo(() => state.record ? JSON.stringify(initialDraft(state.record,state.legends)) : '',[state.record,state.legends])
  const unsaved = useMemo(() => Boolean(draft && JSON.stringify(draft) !== savedBaseline),[draft,savedBaseline])
  const { kept: autoSaved, begin: beginAutoSave, hold: holdAutoSave, release: releaseAutoSave } = useAutoSave({ floorPlanId, processingJobId, runId: state.record?.candidate_run_id, base: state.record?.review?.revision_number ?? 0, draft, unsaved, enabled: canEdit && state.status === 'ready' })

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    let objectUrl = null
    pastePointer.current=null
    Promise.all([
      fetchPlanInterpretation(floorPlanId, { signal: controller.signal, processingJobId }),
      fetchReviewImage(floorPlanId, processingJobId, { signal: controller.signal }),
      fetchSymbolLegends({ signal: controller.signal }),
      listFloorPlans(projectId,{signal:controller.signal}).catch(()=>[]),
      fetchProject(projectId,{signal:controller.signal}).catch(()=>null),
      canEdit ? fetchWorkingCopy(floorPlanId,{processingJobId,signal:controller.signal}).catch(()=>null) : null,
    ]).then(async ([record, blob, legends,plans,project,copy]) => {
      if (record.processing_job_id !== processingJobId) throw new PlanInterpretationApiError()
      objectUrl = URL.createObjectURL(blob)
      const image = await decodeImage(objectUrl)
      const plane = record.candidate.payload.source_plane
      if (image.naturalWidth !== plane.width_pixels || image.naturalHeight !== plane.height_pixels) {
        throw new PlanInterpretationApiError('The review image dimensions do not match the immutable candidate source plane.')
      }
      if (!active) return
      const initial = initialDraft(record,legends)
      setState({ status: 'ready', record, image, legends, error: null,project,plan:plans.find(plan=>plan.id===floorPlanId) || null,plansElsewhere:plans.some(plan=>plan.project_floor_id!==projectFloorId) })
      setRulerStatus({status:'idle',message:null})
      // Changes that were not saved yet come back, one step after the saved plan: Undo takes them away again.
      const kept = usableCopy(copy) ? { proposals: [], furniture: [], ...copy.draft } : null, shown = kept || initial
      setDraft(shown)
      setHistory(kept ? [initial, kept] : [initial])
      setHistoryIndex(kept ? 1 : 0)
      beginAutoSave(shown, kept ? copy.version : 0)
      beginRoutes(routeKey(initial, presentationsOf(initial.symbols, record, legends)))
      setSaveState(kept ? {status:'success',message:'Your changes are back. Press Save draft to make them a version, or Undo to go back to the saved plan.'} : {status:'idle',message:null})
      if (EXPERIMENTAL_SYMBOL_PROVIDERS.has(record.candidate.provenance?.model_release_id)) {
        setLayers((current) => ({ ...current, symbols: true }))
      }
    }).catch((error) => {
      if (!active || error.name === 'AbortError') return
      if (error?.status === 401) window.location.replace('#/signin?reason=session-expired')
      else setState({ status: 'error', record: null, image: null, legends: [], error: errorMessage(error) })
    })
    return () => {
      active = false
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [floorPlanId, processingJobId,projectId,projectFloorId,canEdit,beginAutoSave,beginRoutes])

  const onShortcut = useEffectEvent(event => {
    if (productItem || materialField) {
      if (event.key === 'Escape') { event.preventDefault(); closeProduct(); closeMaterialDefaults() }
      return
    }
    if (event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])') || !(event.ctrlKey || event.metaKey)) return
    const key = event.key.toLowerCase()
    if (key === 's' && canEdit) { event.preventDefault(); if (unsaved) saveReview() }
    else if (key === 'y' || key === 'z') { event.preventDefault(); travel(key === 'y' || event.shiftKey ? 1 : -1) }
  })
  useEffect(() => {
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [])

  useDeviceClipboard({
    sourceKey: `${floorPlanId}:${processingJobId}`,
    draft, selected, plane: state.record?.candidate.payload.source_plane, flat: view === '2d',
    disabled: state.status !== 'ready' || saveState.status === 'saving' || drawingPending || Boolean(productItem || materialField),
    onPaste({ kind, snapshot }) {
      if (kind === 'furniture') { copyFurniture(snapshot, view === '2d' ? pastePointer.current : null); return }
      const symbol = pastedDevice(snapshot, draft, state.record.candidate.payload.source_plane,
        nextDeviceId(),pastePointer.current)
      if (!symbol) {
        setSaveState({status:'error',message:'No free position for a copy. Move the pointer to a clear part of the plan and try again.'})
        return
      }
      pushDraft({ ...draft, symbols: [...draft.symbols, symbol] }, { autoConnect: false })
      setEditingSession(value => value + 1)
      setSelected({ kind: 'symbol', id: symbol.id })
      setTool('select')
      setLayers(current => ({ ...current, symbols: true }))
    },
  })

  const selectedEntity = useMemo(() => (
    selected && draft ? draft[listOf(selected.kind)]?.find((item) => item.id === selected.id && item.disposition !== 'rejected') : null
  ), [draft, selected])
  const focusWireHeight=measurementFocus.kind==='wire-height' && selectedEntity?.id===measurementFocus.target
  const focusDeviceHeight=measurementFocus.kind==='device-height' && selectedEntity?.id===measurementFocus.target
  const focusWiring=measurementFocus.kind==='wiring' && selected?.kind==='wiring' && selectedEntity?.id===measurementFocus.target
  const occupiedWireEnds=new Set([...(selectedEntity?.device_attachments || []).filter(a=>draft?.symbols.some(s=>s.id===a.symbol_id && s.disposition!=='rejected')),...(selectedEntity?.junction_attachments || [])].map(a=>a.point_index))
  const repairEndpoint=selected?.kind==='wiring' && selectedEntity ? [0,selectedEntity.points.length-1].find(index=>!occupiedWireEnds.has(index) && !(index && goesThrough(selectedEntity,draft.symbols))):null
  const repairPlacement=focusWiring && (!selectedEntity.installation_method || selectedEntity.installation_method==='unknown')
  // Furniture has no part in the material list, so a change of it asks the server for no new one.
  const { walls, rooms, symbols, openings, wirings } = draft || {}
  const counted = useMemo(() => walls ? { walls, rooms, symbols, openings, wirings } : null, [walls, rooms, symbols, openings, wirings])
  const bomPreview = useMemo(() => counted && state.record ? {
    candidate_run_id:state.record.candidate_run_id,expected_revision_number:state.record.review?.revision_number ?? null,
    review_complete:false,approved_for_layout:false,wall_thickness_meters:null,wall_height_meters:null,
    evidence_notes:'Unsaved canvas preview. No approval or review is written.',
    ...reviewGeometryPayload(counted),...wiringSavePayload(counted.wirings),
  } : null,[counted,state.record])
  const scores = useMemo(() => detectorScores(state.record), [state.record])
  const toCheck = useMemo(() => draft ? devicesToCheck({ draft, scores, presentations }) : [], [draft, scores, presentations])

  function selectItem(item,event) {
    closeProduct();closeMaterialDefaults()
    const next=toggleSelection(selected,item,event)
    setSelected(next)
  }

  function locateItem(item,event) {
    if (drawingPending || saveState.status === 'saving') return
    selectItem(item,event)
    if (!item) { setViewportFocus(null); return }
    setLayers(current => ({ ...current, [item.kind === 'proposal' ? 'symbols' : listOf(item.kind)]: true }))
    setTool('select')
    if (item.kind === 'proposal') setView('2d') // The 3D view shows only what is on the plan.
    if(event?.shiftKey || event?.evt?.shiftKey || event?.nativeEvent?.shiftKey)return
    setViewportFocus(current => ({ ...item, request: (current?.request || 0) + 1 }))
  }

  function pushDraft(nextDraft, { autoConnect = true } = {}) {
    if (!canEdit) return
    if (saveState.status === 'saving' || nextDraft === draft) return
    setSelected(current=>liveSelection(current,nextDraft))
    if (autoConnect) nextDraft = connectTouchingWireEndpoints(nextDraft,presentationsOf(nextDraft.symbols, state.record, state.legends))
    setHistory((prev) => [...prev.slice(0, historyIndex + 1), nextDraft])
    setHistoryIndex((prev) => prev + 1)
    setDraft(nextDraft)
    setSaveState({ status: 'idle', message: null })
  }

  /** The suggested ways to the panel belong to the change they follow from, so Undo takes both back in one step. */
  function showRoutes(answer) {
    const next = withRoutes(draft, answer)
    if (next === draft) return draft
    setDraft(next)
    setHistory(entries => entries.map((entry, index) => index === historyIndex ? next : entry))
    setSelected(current => liveSelection(current, next))
    return next
  }

  /** One step back (-1) or forward (1) through the changes. */
  function travel(by) {
    if (saveState.status === 'saving') return
    setDrawingPending(false)
    setEditingSession(value => value + 1)
    const next = history[historyIndex + by]
    if (!next) return
    setHistoryIndex(historyIndex + by)
    setDraft(next)
    setSelected(current => liveSelection(current, next))
    setSaveState({ status: 'idle', message: null })
  }
  const handleUndo = () => travel(-1), handleRedo = () => travel(1)

  function handleAddWall(wall) {
    if(saveState.status==='saving')return false
    let next
    try {next=addConnectedWall(draft,wall)}catch(error){setSaveState({status:'error',message:error.message});return false}
    if(next===draft)return false
    pushDraft(next, { wallChange: true })
    setSelected({ kind: 'wall', id:next.walls.at(-1).id })
    setLayers((cur) => ({ ...cur, walls: true }))
    return true
  }

  function handleUpdateWall(updated,options) {
    if(saveState.status==='saving')return
    try {
      updated={...updated,disposition:updated.disposition==='added'?'added':'corrected'}
      const next=moveConnectedWall(draft,updated,options)
      const plane=state.record.candidate.payload.source_plane
      if(next.walls.some(w=>w.disposition!=='rejected'&&[w.start,w.end].some(p=>p.x<0||p.y<0||p.x>plane.width_pixels||p.y>plane.height_pixels)))throw new Error('Wall edit would leave the source page.')
      if(next.symbols.some(s=>s.disposition!=='rejected'&&(s.center.x<0||s.center.y<0||s.center.x>plane.width_pixels||s.center.y>plane.height_pixels)))throw new Error('Wall edit would move a mounted device outside the source page.')
      pushDraft(next, { wallChange: true })
    }catch(error){setSaveState({status:'error',message:error.message})}
  }

  function handleDeleteWall(wallId, detachMounted = false) {
    if(saveState.status==='saving')return
    try {pushDraft(deleteConnectedWall(draft,wallId,{detachMounted}), { wallChange: true })}
    catch(error){setSelected({kind:'wall',id:wallId});setSaveState({status:'error',message:error.message});return}
    if (detachMounted) setSaveState({status:'idle',message:'Devices kept in place. Select a device to choose its new mounting wall.'})
    if (selected?.id === wallId) setSelected(null)
  }

  function excludeStaleRooms() {
    const nextRooms = draft.rooms.map((r) => r.id.startsWith('room-') ? { ...r, disposition: 'rejected' } : r)
    pushDraft({ ...draft, rooms: nextRooms })
  }

  function updateSelected(replacement) {
    if (!selected) return
    if(selected.kind==='wall'){handleUpdateWall(replacement);return}
    if (selected.kind === 'wiring') {
      editWireNetwork(current => updateWireNetwork(current, {...replacement,
        ...(replacement.origin === 'generated' ? {suppression_reason:null} : {}),
        disposition: replacement.disposition === 'rejected' || replacement.disposition === 'added' ? replacement.disposition : 'corrected'}))
      return
    }
    const key = listOf(selected.kind)
    const isWall = selected.kind === 'wall'
    const nextDraft = {
      ...draft,
      [key]: draft[key].map((item) => item.id === selected.id ? replacement : item),
    }
    pushDraft(nextDraft, { wallChange: isWall })
  }

  /** Changes the type or price of the chosen device and, unless `only`, of the others like it. */
  function updateDeviceType(patch, only = false) {
    if (selected?.kind !== 'symbol') return
    pushDraft({...draft,symbols:updateRelatedSymbols(draft.symbols,selected.id,state.record,patch,only)})
  }

  /** A room from two opposite corners. Its card opens, so it can get a name. */
  function addRoom(one, other) {
    if (!canEdit || saveState.status === 'saving') return
    const id = nextManualId(history.flatMap(entry => entry.rooms), 'manual-room')
    const boundary = [one, { x: other.x, y: one.y }, other, { x: one.x, y: other.y }].map(({ x, y }) => ({ x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) }))
    pushDraft({ ...draft, rooms: [...draft.rooms, { id, disposition: 'accepted', name: null, boundary }] })
    setSelected({ kind: 'room', id }); setTool('select')
    setLayers(current => ({ ...current, rooms: true }))
  }

  function updateRoom(room) {
    const nextRooms = draft.rooms.map((item) => item.id === room.id ? room : item)
    pushDraft({ ...draft, rooms: nextRooms })
  }

  /** A door or window on a wall. Its card opens, so its size can be corrected. */
  function addOpening(opening) {
    if (!canEdit || saveState.status === 'saving') return
    const id = nextManualId(history.flatMap(entry => entry.openings || []), 'manual-opening')
    pushDraft({ ...draft, openings: [...(draft.openings || []), { id, disposition: 'added', ...opening }] }, { autoConnect: false })
    setSelected({ kind: 'opening', id }); setLayers(current => ({ ...current, openings: true }))
  }

  function updateOpening(opening) {
    const disposition = opening.disposition === 'added' ? 'added' : 'corrected'
    pushDraft({ ...draft, openings: draft.openings.map(item => item.id === opening.id ? { ...opening, disposition } : item) }, { autoConnect: false })
  }

  /** Takes over doors and windows the scan suggested. `kind` answers "Door or window?". */
  function acceptSuggestions(ids, kind = null) {
    if (!canEdit || saveState.status === 'saving') return
    const { draft: next, lost } = acceptOpenings(draft, ids, kind)
    if (next !== draft) pushDraft(next, { autoConnect: false })
    if (lost.length) setSaveState({ status: 'error', message: lost.length === 1 ? 'One of them has no wall. Draw its wall first, or remove it.' : `${lost.length} of them have no wall. Draw the walls first, or remove them.` })
  }

  function removeOpening(id) {
    pushDraft({ ...draft, openings: draft.openings.map(item => item.id === id ? { ...item, disposition: 'rejected' } : item) }, { autoConnect: false })
  }

  /** The scale that furniture needs, and the sheet it stands on. */
  const furnitureSheet = () => ({ scale: state.record.routing_context?.pixels_per_meter, width: state.record.candidate.payload.source_plane.width_pixels, height: state.record.candidate.payload.source_plane.height_pixels })

  /** A piece of furniture: { kind, center, turn_degrees } and its own size, if it has one. Its card opens. */
  function addFurniture({ kind, center, turn_degrees, size_meters }) {
    if (!canEdit || saveState.status === 'saving') return
    if (draft.furniture.length >= 1000) { setSaveState({ status: 'error', message: 'A plan can have up to 1,000 pieces of furniture.' }); return }
    const id = nextManualId(history.flatMap(entry => entry.furniture || []), 'furniture')
    pushDraft({ ...draft, furniture: [...draft.furniture, { id, kind, center, turn_degrees, ...size_meters && { size_meters }, source: 'manual' }] }, { autoConnect: false })
    setSelected({ kind: 'furniture', id }); setLayers(current => ({ ...current, furniture: true }))
  }

  function updateFurniture(piece) {
    const old = draft.furniture.find(item => item.id === piece.id)
    if (!old || JSON.stringify(old) === JSON.stringify(piece)) return
    pushDraft({ ...draft, furniture: draft.furniture.map(item => item === old ? piece : item) }, { autoConnect: false })
  }

  /** Changes the chosen piece: { kind }, { size_meters } or { turn_degrees }. What stands at a wall stays at it. */
  function changeFurniture(change) { updateFurniture(changed(selectedEntity, change, draft.walls, furnitureSheet().scale)) }
  function turnFurniture(by) { changeFurniture({ turn_degrees: fullTurn(selectedEntity.turn_degrees + by) }) }

  /** Another one like it: at a point, or beside it where there is room. */
  function copyFurniture(piece, point = null) {
    addFurniture({ ...piece, ...copyOf(piece, point, { ...furnitureSheet(), walls: draft.walls, furniture: draft.furniture, snapping: preferences.snapping }) })
  }

  function removeFurniture(id) {
    pushDraft({ ...draft, furniture: draft.furniture.filter(item => item.id !== id) }, { autoConnect: false })
  }

  function updateSymbol(symbol, snap = null) {
    if (saveState.status === 'saving') return false
    const plane = state.record.candidate.payload.source_plane
    const center = clampDevicePoint(symbol.center, plane.width_pixels, plane.height_pixels)
    if (!center) return false
    const next = moveConnectedDevice(draft, {...symbol, center}, snap, presentations)
    if (next === draft) return false
    pushDraft(next)
    return true
  }

  /** A number no device or suggestion had since the plan was opened, so Undo never brings back two of them. */
  function nextDeviceId() { return nextManualId(history.flatMap(entry => [...entry.symbols, ...(entry.proposals || [])]), 'manual-symbol') }

  /** Suggested devices wait on the plan for an answer. New ones take the place of those that still wait. */
  function showSuggestedDevices(proposals) {
    if (!canEdit || saveState.status === 'saving') return
    pushDraft({ ...draft, proposals }, { autoConnect: false })
    setSelected(null); setTool('select'); setView('2d'); setScalePanel(null); setLists('symbol')
    setLayers(current => ({ ...current, symbols: true }))
  }
  function acceptSuggestedDevices(ids) { pushDraft(acceptProposals(draft, ids)) }
  function removeSuggestedDevices(ids) { pushDraft(removeProposals(draft, ids), { autoConnect: false }) }

  function removeSymbol(id) {
    if (draft.proposals?.some(item => item.id === id)) { removeSuggestedDevices([id]); return }
    pushDraft({ ...detachDevice(withoutSuggestions(draft, id), id), symbols: draft.symbols.map((item) => item.id === id ? { ...item, disposition: 'rejected' } : item) })
  }

  function moveWirePoint(id, index, point, snap = null) {
    if (saveState.status === 'saving') return
    const plane = state.record.candidate.payload.source_plane
    editWireNetwork(current => moveConnectedWirePoint(current, id, index, point, plane.width_pixels, plane.height_pixels, snap, presentations))
  }

  function handleAddWire(points,vertices=points.map(point=>({point})),attributes={}) {
    if (saveState.status === 'saving' || draft.wirings.length >= 2048) return false
    try { pushDraft(commitWiringPath(draft,vertices,{...withWiringMethod({},drawingWireMethod),...attributes}),{autoConnect:false}) }
    catch(error){setSaveState({status:'error',message:error.message});return false}
    setLayers((current) => ({ ...current, wirings: true }))
    return true
  }

  function editWireNetwork(edit) {
    if (saveState.status === 'saving') return
    try { pushDraft(edit(draft)) }
    catch (error) { setSaveState({status:'error',message:error.message}) }
  }

  function addEntity(kind, legendId = '') {
    if(drawingPending){setSaveState({status:'error',message:'Finish wiring with Done or Enter first.'});return}
    if (kind === 'symbol') {
      if (!canEdit || saveState.status === 'saving') return
      closeProduct(); closeMaterialDefaults()
      setTool('place-device'); setSelected(null); setPlacementLegendId(String(legendId)); setView('2d')
      setLayers(current => ({...current, symbols: true}))
      return
    }
    const plane = state.record.candidate.payload.source_plane
    const center = { x: Math.round(plane.width_pixels / 2), y: Math.round(plane.height_pixels / 2) }
    const radius = Math.min(50, plane.width_pixels / 4, plane.height_pixels / 4)
    if (kind === 'wiring') {
      // Its ends are chosen in its card, so a wire can be made without the mouse.
      const ends=[{x:center.x-radius,y:center.y},{x:center.x+radius,y:center.y}]
      try {
        const next=commitWiringPath(draft,ends.map(point=>({point})),withWiringMethod({},drawingWireMethod))
        pushDraft(next,{autoConnect:false});setSelected({kind,id:next.wirings.at(-1).id});setLayers(current=>({...current,wirings:true}))
      } catch(error){setSaveState({status:'error',message:error.message})}
      return
    }
    const key = `${kind}s`
    const prefix = `manual-${kind}`
    const id = nextManualId(draft[key], prefix)
    const entity = kind === 'wall'
      ? { id, disposition: 'accepted', start: { x: center.x - radius, y: center.y }, end: { x: center.x + radius, y: center.y }, estimated_thickness_pixels: 12 }
      : kind === 'room'
        ? { id, disposition: 'accepted', name: null, boundary: [
            { x: center.x - radius, y: center.y - radius }, { x: center.x + radius, y: center.y - radius },
            { x: center.x + radius, y: center.y + radius }, { x: center.x - radius, y: center.y + radius },
          ] }
        : { id, disposition: 'unresolved', center, symbol_legend_id: null }
    pushDraft({ ...draft, [key]: [...draft[key], entity] }, { wallChange: kind === 'wall' })
    setSelected({ kind, id })
    setLayers((current) => ({ ...current, [`${kind}s`]: true }))
    setView('2d')
  }

  /** Saves the plan as an unfinished draft. Answers the saved record, or nothing when that was not possible. */
  async function saveReview() {
    if (!canEdit || saveState.status === 'saving') return null
    if (drawingPending) { setSaveState({ status: 'error', message: 'Finish the wire with Done or Enter before saving.' }); return null }
    setSaveState({ status: 'saving', message: 'Saving…' })
    await holdAutoSave()
    try {
      const record = await savePlanReview(floorPlanId, {
        candidate_run_id: state.record.candidate_run_id,
        expected_revision_number: state.record.review?.revision_number ?? null,
        review_complete: false, approved_for_layout: false, wall_thickness_meters: null, wall_height_meters: null,
        evidence_notes: state.record.review?.evidence_notes?.trim() || 'Unfinished wall-first review draft. Not approved for canonical layout.',
        // Preserve review layers not edited by this workspace; never silently erase them.
        ...Object.fromEntries(['openings', 'panels', 'scale_evidence', 'observed_wiring', 'checklist']
          .filter((key) => state.record.review?.[key] != null).map((key) => [key, state.record.review[key]])),
        ...reviewGeometryPayload(draft),
        openings:answeredOpenings(draft.openings),
        ...(draft.proposals?.length ? { proposed_symbols: draft.proposals } : {}),
        ...(draft.furniture?.length ? { furniture: draft.furniture } : {}),
        ...wiringSavePayload(draft.wirings),
      })
      setState((current) => ({ ...current, record }))
      const savedDraft = initialDraft(record,state.legends)
      setDraft(savedDraft)
      beginAutoSave(savedDraft)
      beginRoutes(routeKey(savedDraft, presentationsOf(savedDraft.symbols, record, state.legends)))
      setHistory((previous) => [...previous.slice(0, historyIndex), savedDraft, ...previous.slice(historyIndex + 1)])
      setSaveState({ status: 'success', message: `Saved as version ${record.review.revision_number}.` })
      submission.reload()
      return record
    } catch (error) {
      releaseAutoSave()
      if (error?.status === 401) window.location.replace('#/signin?reason=session-expired')
      else setSaveState({ status: 'error', message: errorMessage(error) })
      return null
    }
  }

  return {
    canEdit, measurementTargets, state, draft, legendScope, studioBOM, updateStudioBOM, availableLegendIds, otherLegendLayouts, selected, setSelected,
    viewportFocus, setViewportFocus, productSelection, productField, materialField, productItem, productKind, effectiveSelection, batchItems, multiple, productTargets,
    handleProductSaved, closeProduct, closeMaterialDefaults, openProduct, openBatchProduct, openMaterialDefaults, savePlanMaterials, saveState,
    setSaveState, rulerStatus, scaleRevision, measurements, view, setView, preferences, layers, setLayers, tool, setTool, placementLegendId,
    setPlacementLegendId, setDrawingWireMethod, drawingWireMethod, drawingPending, setDrawingPending, editingSession, analysisRegion, setAnalysisRegion,
    scalePanel, setScalePanel, measurementFocus, blueprintOpacity, setBlueprintOpacity, history, historyIndex, notePointer, reloadPlan,
    placementCanvas, staleRoomsWarning, applyRuler, saveSheet, sheetModel, openRuler, openScale, selectPlanArea, useConnectionDefaults, selectedEntity,
    focusWireHeight, focusDeviceHeight, focusWiring, repairEndpoint, repairPlacement, presentations, bomPreview, unsaved, autoSaved, selectItem, locateItem,
    pushDraft, handleUndo, handleRedo, handleAddWall, handleUpdateWall, handleDeleteWall, excludeStaleRooms, updateSelected, updateDeviceType, updateRoom,
    updateSymbol, removeSymbol, moveWirePoint, handleAddWire, editWireNetwork, addEntity, saveReview, lists, setLists, submission, scores, toCheck,
    newFurniture, setNewFurniture, addFurniture, updateFurniture, changeFurniture, turnFurniture, copyFurniture, removeFurniture,
    addRoom, openingKind, setOpeningKind, addOpening, updateOpening, removeOpening, acceptSuggestions, nextDeviceId, showSuggestedDevices, acceptSuggestedDevices, removeSuggestedDevices,
    homeruns, placementQuestion: () => placementQuestion(draft, state.record.candidate_run_id, Number(nextDeviceId().slice(-4))), setScaleRevision, productPreview,
  }
}
