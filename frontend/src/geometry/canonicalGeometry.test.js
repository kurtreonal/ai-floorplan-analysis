import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import {
  normalizeCanonicalGeometry,
} from './canonicalGeometry.js'

const fixture = JSON.parse(readFileSync(new URL('../../../fixtures/canonical_geometry_v1.json', import.meta.url), 'utf8'))
const compatibilityFixture = JSON.parse(readFileSync(new URL('../../../fixtures/canonical_geometry_compatibility_v1.json', import.meta.url), 'utf8'))
const clone = (value) => structuredClone(value)

function changed(path, value) {
  const result = clone(fixture)
  let target = result
  for (const key of path.slice(0, -1)) target = target[key]
  target[path.at(-1)] = value
  return result
}

describe('normalizeCanonicalGeometry', () => {
  it('accepts the shared fixture as a fresh deeply immutable value', () => {
    const normalized = normalizeCanonicalGeometry(fixture)
    expect(normalized).toEqual(fixture)
    expect(normalized).not.toBe(fixture)
    expect(Object.isFrozen(normalized)).toBe(true)
    expect(Object.isFrozen(normalized.symbols[0].position)).toBe(true)
  })

  it('shares the v1-native and reserved-v2 compatibility decision with Python', () => {
    expect(compatibilityFixture.decision_fixture_version).toBe(1)
    expect(compatibilityFixture.current_contract).toEqual({
      schema_version: 1,
      document_fixture: 'canonical_geometry_v1.json',
      python_expectation: 'accept',
      javascript_expectation: 'accept',
      storage_behavior: 'read_native_without_rewrite',
    })
    expect(normalizeCanonicalGeometry(fixture)).toEqual(fixture)
    const future = { ...clone(fixture), schema_version: compatibilityFixture.reserved_contract.extension_schema_version }
    expect(() => normalizeCanonicalGeometry(future)).toThrow('The canonical geometry document is invalid.')
  })

  it('keeps the look of a floor when there is one, and takes only a known one', () => {
    expect(normalizeCanonicalGeometry(fixture).rooms[0]).not.toHaveProperty('floor_finish')
    const chosen = clone(fixture); chosen.rooms[0].floor_finish = 'dark_tile'
    expect(normalizeCanonicalGeometry(chosen)).toEqual(chosen)
    for (const wrong of ['marble', null, 1]) { chosen.rooms[0].floor_finish = wrong; expect(() => normalizeCanonicalGeometry(chosen)).toThrow('The canonical geometry document is invalid.') }
  })

  it('accepts empty geometry collections', () => {
    const empty = clone(fixture)
    for (const key of ['walls', 'rooms', 'symbols', 'routes']) empty[key] = []
    expect(normalizeCanonicalGeometry(empty)).toEqual(empty)
  })

  it.each([
    [['schema_version'], 2],
    [['project_id'], true],
    [['project_id'], Number.MAX_SAFE_INTEGER + 1],
    [['floor', 'elevation_meters'], Number.NaN],
    [['coordinate_system', 'unit'], 'pixel'],
    [['coordinate_system', 'pixels_per_meter'], 0],
    [['coordinate_system', 'width_meters'], 7],
    [['walls', 0, 'length_meters'], 3],
    [['walls', 0, 'angle_degrees'], Number.POSITIVE_INFINITY],
    [['walls', 0, 'height_meters'], 0],
    [['rooms', 0, 'boundary'], [{ x: 0, y: 0 }]],
    [['symbols', 0, 'source_type'], 'raw'],
    [['symbols', 0, 'status'], 'deleted'],
    [['symbols', 0, 'class', 'id'], -1],
    [['routes', 0, 'points'], []],
    [['routes', 0, 'points', 0, 'project_floor_id'], false],
    [['routes', 0, 'points', 0, 'elevation_meters'], Number.NEGATIVE_INFINITY],
  ])('rejects malformed contract value %#', (path, value) => {
    expect(() => normalizeCanonicalGeometry(changed(path, value))).toThrow('The canonical geometry document is invalid.')
  })

  it('rejects missing, unknown, and malformed objects and arrays', () => {
    const missing = clone(fixture)
    delete missing.routes
    const unknown = { ...clone(fixture), surprise: true }
    const malformed = changed(['walls'], {})
    for (const value of [missing, unknown, malformed, null, []]) {
      expect(() => normalizeCanonicalGeometry(value)).toThrow(TypeError)
    }
  })

  it('enforces detected/manual provenance and polygon closure rules', () => {
    const wrongIdentity = changed(['symbols', 1, 'id'], 'detected:601')
    const closedRoom = clone(fixture)
    closedRoom.rooms[0].boundary.push(clone(closedRoom.rooms[0].boundary[0]))
    for (const value of [wrongIdentity, closedRoom]) {
      expect(() => normalizeCanonicalGeometry(value)).toThrow(TypeError)
    }
  })
})
