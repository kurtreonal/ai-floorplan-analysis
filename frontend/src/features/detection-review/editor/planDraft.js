// The working copy of a plan: how it starts from a saved record, and the words for what can go wrong.
import { PlanInterpretationApiError } from '../../../api/planInterpretation.js'
import { LayoutApiError } from '../../../api/layouts.js'
import { connectTouchingWireEndpoints } from '../deviceConnections.js'
import { autoLinkSymbols, describeReviewSymbol } from '../devicePresentation.js'
import { initialWiringDraft } from '../observedWiringDraft.js'
import { suggestedOpenings } from '../openingSuggestions.js'

export function decodeImage(url) {
  return new Promise((resolve, reject) => {
    const image = new window.Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = url
  })
}

export const EXPERIMENTAL_SYMBOL_PROVIDERS = new Set([
  'experimental_pull_station_template',
  'experimental_reviewed_symbol_yolo',
  'experimental_linked_legend_yolo',
  'development_multiclass56_yolo',
])

export function initialDraft(record, legends = []) {
  const draft = rawInitialDraft(record,legends)
  // Resolve plan defaults in scene/takeoff adapters, not as item overrides.
  // Otherwise switching setup leaves synthetic old heights frozen in the draft.
  draft.openings=structuredClone(record.review?.openings??record.draft_review?.openings??[])
  if(!record.review?.approved_for_layout)draft.openings.push(...suggestedOpenings(record.candidate.payload.openings?.items??[],draft.openings))
  draft.proposals=structuredClone(record.review?.proposed_symbols??record.draft_review?.proposed_symbols??[])
  if (record.review?.approved_for_layout) return draft
  return connectTouchingWireEndpoints(draft,Object.fromEntries(draft.symbols.map(s =>
    [s.id,describeReviewSymbol(s,record,legends)])))
}

function rawInitialDraft(record, legends = []) {
  if (record.review) {
    return {
      walls: record.review.walls,
      rooms: record.review.rooms,
      wirings: initialWiringDraft(record),
      symbols: autoLinkSymbols(record.review.symbols.map((symbol) => ({
        id: symbol.id,
        disposition: symbol.disposition,
        center: symbol.center,
        symbol_legend_id: symbol.symbol_legend_id,
        custom_unit_price: symbol.custom_unit_price ?? null,
        mounting_height_meters: symbol.mounting_height_meters ?? null,
        mounting_wall_id: symbol.mounting_wall_id ?? null,
        ...Object.fromEntries(['mounting_reference','mounting_height_source','terminal_offset_meters','homerun_panel_id','homerun_other_floor','panel_name'].filter(k=>symbol[k]!=null).map(k=>[k,symbol[k]])),
        ...(symbol.gang_count_confirmed ? {gang_count_confirmed:true} : {}),
      })),record,legends),
    }
  }
  const payload = record.candidate.payload
  return {
    wirings: initialWiringDraft(record),
    walls: record.draft_review?.walls ?? record.draft_walls ?? payload.walls.items.map((item) => ({
      id: item.id,
      disposition: 'accepted',
      start: item.start,
      end: item.end,
      estimated_thickness_pixels: item.estimated_thickness_pixels ?? 12,
    })),
    rooms: record.draft_review?.rooms ?? payload.rooms.items.map((item) => ({
      id: item.id,
      disposition: 'accepted',
      name: item.label,
      boundary: item.boundary,
    })),
    symbols: autoLinkSymbols(record.draft_review?.symbols ?? payload.symbols.items.map((item) => ({
      id: item.id,
      disposition: 'unresolved',
      center: item.center,
      symbol_legend_id: null,
    })),record,legends),
  }
}

export function errorMessage(error) {
  if (error?.status === 401) return null
  if (error?.code === 'SYMBOL_MAPPING_REQUIRED') return 'Map every accepted symbol to an approved VED legend class before completing review.'
  if (error?.code === 'PROVISIONAL_SWITCH_COUNT_REQUIRES_CORRECTION') return 'Correct the provisional switch gang count before final approval. You can still save an unfinished draft.'
  if (error?.code === 'METRIC_INPUTS_UNRESOLVED') return 'Approve the exact page scale and floor elevation from the project page first.'
  if (error?.code === 'SCALE_REFERENCE_MISMATCH') return 'The approved scale dimensions do not match this normalized page. Review the scale again.'
  if (error?.code === 'STALE_REVIEW_REVISION') return 'A newer review revision exists. Reload before saving.'
  if (error?.code === 'STALE_INTERPRETATION_RUN') return 'This analysis has been superseded. Open the latest result from the project to edit and save; this historical result stays preserved.'
  if (error?.code === 'STALE_LAYOUT_VERSION') return 'A newer canonical layout exists. Reload before saving.'
  return error instanceof PlanInterpretationApiError || error instanceof LayoutApiError
    ? error.message
    : 'The floor-plan review could not be completed.'
}

export function nextManualId(values, prefix) {
  const numbers = values
    .filter((item) => item.id.startsWith(`${prefix}-`))
    .map((item) => Number(item.id.slice(prefix.length + 1)))
  return `${prefix}-${String(Math.max(0, ...numbers) + 1).padStart(4, '0')}`
}
