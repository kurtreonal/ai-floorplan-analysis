import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../../components/ui/icon.jsx'
import { Loading } from '../../../components/ui/loading.jsx'
import { Tabs, TabsList, TabsTrigger } from '../../../components/ui/tabs.jsx'
import { cn } from '../../../lib/utils.js'
import { count } from '../../admin/catalogWords.js'
import { IndividualPriceEditor } from '../../estimation/IndividualPriceEditor.jsx'
import { ManualBOMSettings } from '../../estimation/ManualBOMSettings.jsx'
import { WorkspaceProductEditor } from '../WorkspaceProductEditor.jsx'
import { CardTitle, EditorCard, Note } from './CardParts.jsx'
import { DeviceCard } from './DeviceCard.jsx'
import { FurnitureCard } from './FurnitureCard.jsx'
import { LISTS } from './editorWords.js'
import { ItemsList } from './ListsCard.jsx'
import { MaterialsList } from './MaterialsList.jsx'
import { live, namedDevices } from './planTodo.js'
import { floating, LinkButton } from './pills.jsx'
import { OpeningCard } from './OpeningCard.jsx'
import { ProposalCard } from './ProposalCard.jsx'
import { RoomCard } from './RoomCard.jsx'
import { SeveralCard } from './SeveralCard.jsx'
import { WallCard } from './WallCard.jsx'
import { WireCard } from './WireCard.jsx'

const CARDS = { symbol: ['Device', DeviceCard], proposal: ['Suggested device', ProposalCard], wiring: ['Wire', WireCard], wall: ['Wall', WallCard], opening: ['Door or window', OpeningCard], room: ['Room', RoomCard], furniture: ['Furniture', FurnitureCard] }

/** The brand and product of what is chosen. */
function ProductCard({ editor, projectId, floorPlanId }) {
  const { productItem: item, productKind: kind, productTargets, productSelection, productField, presentations, studioBOM, state, closeProduct, handleProductSaved } = editor, planning = studioBOM?.planning, several = productSelection.ids?.length || 0
  return <EditorCard label="Brand and product" wide onClose={closeProduct}>
    <CardTitle note="Brand and product">{several > 1 ? count(several, kind === 'symbol' ? 'device' : 'wire', kind === 'symbol' ? 'devices' : 'wires') : kind === 'symbol' ? presentations[item.id]?.name : 'Wire'}</CardTitle>
    {planning ? <WorkspaceProductEditor key={`${kind}:${item.id}:${productSelection.ids?.join(',') || 'single'}:${planning.material_selection_revision}:${productField}`} projectId={projectId} floorPlanId={floorPlanId} candidateRunId={state.record.candidate_run_id} item={item} targetItems={productTargets} kind={kind} planning={planning} focusField={productField || (kind === 'symbol' ? 'device' : 'wire')} onClose={closeProduct} onSaved={handleProductSaved}/> : <Loading label="Opening the products…" rows={3}/>}
  </EditorCard>
}

/** What this plan uses wherever nothing else was chosen. */
function MaterialsCard({ editor, projectId, floorPlanId }) {
  const { studioBOM, materialField, saveState, closeMaterialDefaults, savePlanMaterials, setScaleRevision } = editor, planning = studioBOM?.planning
  const names = namedDevices(editor), wireNames = Object.fromEntries(editor.draft.wirings.filter(live).map((wire, index) => [wire.id, `Wire ${index + 1}`]))
  return <EditorCard label="Material choices" wide onClose={closeMaterialDefaults}>
    <CardTitle>Material choices</CardTitle><Note>They count for the whole plan. A product you choose for one device or wire goes first.</Note>
    {planning ? <><ManualBOMSettings key={planning.material_selection_revision} options={planning} values={planning.material_selection} focusField={materialField} disabled={saveState.status === 'pricing'} onChange={savePlanMaterials}/><IndividualPriceEditor projectId={projectId} floorPlanId={floorPlanId} nameOf={id => names[id]?.name || wireNames[id]} onSaved={() => setScaleRevision(current => current + 1)}/></> : <Loading label="Opening the materials…" rows={3}/>}
  </EditorCard>
}

/** The right side of the editor. Nothing is open until something is chosen or the lists are asked for. */
export function EditorSide({ editor, moving, onMove, onLookInside, onPrices, onDownload, onUpload, onLayoutTypes, onSuggest, onPlacePanel, ...plan }) {
  const { canEdit, lists, setLists, scalePanel, selected, setSelected, selectedEntity, multiple, productItem, materialField } = editor
  const [find, setFind] = useState(''), [kind, setKind] = useState('symbol'), last = useRef(null), side = useRef(null)
  const listed = lists && lists !== 'materials' ? lists : kind, item = multiple ? 'several' : selectedEntity ? `${selected.kind}:${selected.id}` : null
  const shut = () => { setSelected(null); setLists(null); requestAnimationFrame(() => document.getElementById('lists')?.focus()) }
  const back = () => { last.current = selected?.id; setSelected(null) }
  // The row someone chose is gone once the card opens, and the other way round: keep the keyboard on what came of it.
  useEffect(() => {
    if (document.activeElement !== document.body || !side.current) return
    const row = !item && last.current && side.current.querySelector(`[data-item="${CSS.escape(last.current)}"]`)
    ;(row || (item && side.current.querySelector('[data-back]')))?.focus({ preventScroll: !row })
  }, [item])
  if (scalePanel) return null
  if (canEdit && productItem) return <ProductCard editor={editor} {...plan}/>
  if (canEdit && materialField) return <MaterialsCard editor={editor} {...plan}/>
  if (item) {
    const [label, Card] = multiple ? ['What you chose', SeveralCard] : CARDS[selected.kind]
    return <div ref={side} className="contents"><EditorCard label={label} onClose={shut}>
      {lists && <LinkButton data-back onClick={back} className="-mt-2 -mb-2 -ml-2 flex items-center gap-1 self-start no-underline"><Icon name="back" className="size-4.5"/>{lists === 'materials' ? 'Material list' : `All ${LISTS.find(([value]) => value === listed)[1].toLowerCase()}`}</LinkButton>}
      <Card key={item} editor={editor} moving={moving} onMove={onMove} onLookInside={onLookInside} onPlacePanel={onPlacePanel}/>
    </EditorCard></div>
  }
  if (!lists) return <button type="button" id="lists" onClick={() => setLists(kind)} className={cn(floating, 'absolute top-19.5 right-3.5 z-5 flex min-h-11 cursor-pointer items-center gap-2 rounded-3xl px-4 font-semibold transition-colors duration-150 hover:bg-accent focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring @max-[1050px]/ed:top-31 @max-[900px]/ed:top-auto @max-[900px]/ed:right-2 @max-[900px]/ed:bottom-3 @max-[900px]/ed:size-11.5 @max-[900px]/ed:justify-center @max-[900px]/ed:p-0 @max-[480px]/ed:bottom-19')}><Icon name="list"/><span className="@max-[900px]/ed:sr-only">Lists</span></button>
  return <div ref={side} className="contents"><Tabs className="contents" value={lists === 'materials' ? 'materials' : 'items'} onValueChange={next => setLists(next === 'materials' ? next : kind)}>
    <EditorCard label="Lists" wide onClose={shut} header={<TabsList aria-label="Lists" className="shrink-0 gap-0.5 pr-11 pl-3 *:px-1.5 *:text-[15px] *:whitespace-nowrap"><TabsTrigger value="items">{LISTS.find(([value]) => value === listed)[1]}</TabsTrigger><TabsTrigger value="materials">Material list</TabsTrigger></TabsList>}>
      {lists === 'materials' ? <MaterialsList editor={editor} onPrices={onPrices} onDownload={onDownload} onUpload={onUpload} onLayoutTypes={onLayoutTypes} onPlacePanel={onPlacePanel}/>
        : <ItemsList editor={editor} kind={listed} onKind={next => { setKind(next); setLists(next) }} find={find} onFind={setFind} onSuggest={onSuggest} onPlacePanel={onPlacePanel}/>}
    </EditorCard>
  </Tabs></div>
}
