// The furniture that a plan can have. catalog.json is the only place that describes a piece; its `about` says how to read it.
// Furniture is for looks only: it is never in the material list, the prices, the routes or the reports.
import catalog from './catalog.json'

export const FURNITURE_GROUPS = catalog.groups
export const FURNITURE = catalog.pieces
const byId = new Map(FURNITURE.map(piece => [piece.id, piece]))

/** The piece with this id, or null when the catalog has none. */
export const furniturePiece = id => byId.get(id) ?? null

/** The groups in their order, each with its pieces. */
export const furnitureByGroup = () => FURNITURE_GROUPS.map(name => ({ name, pieces: FURNITURE.filter(piece => piece.group === name) }))
