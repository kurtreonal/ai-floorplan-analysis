import { expect, it } from 'vitest'
import { Box3, Raycaster, Vector3 } from 'three'
import { furnitureMeshes } from './furniture.js'
import { PIECES } from './furniturePieces.js'
import { pieceArea } from './furnishRooms.js'

const kinds = { bed: { wide: 1.6 }, nightTable: { lamp: true }, counter: { long: 2.4 }, shower: { side: -1 } }
const ON_TOP = { counter: .3, basin: .26, drawers: .26 } // taps and a vase
const size = list => { const box = new Box3(); furnitureMeshes(list).forEach(mesh => box.expandByObject(mesh)); return box }

it.each(Object.keys(PIECES))('keeps a %s within the room it asks for, whichever way it is turned', piece => {
  for (const turn of [0, Math.PI / 2, Math.PI, .6]) {
    const one = { piece, x: 3, y: 4, turn, ...kinds[piece] }, { min, max } = size([one]), corners = pieceArea(one)
    const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y)
    expect(min.x).toBeGreaterThan(Math.min(...xs) - .03); expect(max.x).toBeLessThan(Math.max(...xs) + .03)
    expect(min.z).toBeGreaterThan(Math.min(...ys) - .03); expect(max.z).toBeLessThan(Math.max(...ys) + .03)
    expect(max.y).toBeLessThanOrEqual(PIECES[piece].high + (ON_TOP[piece] ?? .03)); expect(min.y).toBeGreaterThan(-.001)
  }
})
it('stays three meshes at most, however many rooms there are, and a click goes through them', () => {
  const list = Array.from({ length: 40 }, (_, i) => Object.keys(PIECES).map(piece => ({ piece, x: i * 5, y: 0, turn: 0, ...kinds[piece] }))).flat(), meshes = furnitureMeshes(list)
  expect(meshes.length).toBeLessThanOrEqual(3)
  expect(new Raycaster(new Vector3(0, 5, .3), new Vector3(0, -1, 0)).intersectObjects(meshes)).toEqual([])
})
