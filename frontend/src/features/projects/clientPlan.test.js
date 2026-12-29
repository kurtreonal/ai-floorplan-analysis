import { expect, it } from 'vitest'
import { buildPlanScene } from '../detection-review/draftRoomScene.js'
import { planOf } from './clientPlan.js'

const draft = { rooms: [], walls: [{ id: 'w', disposition: 'added', start: { x: 0, y: 100 }, end: { x: 1000, y: 100 } }], symbols: [{ id: 's', class_name: 'Switch', disposition: 'added', center: { x: 200, y: 110 } }], observed_wiring: [], generated_wiring: [] }
const sizes = { pixels_per_meter: 100, estimated: false, height_basis: 'custom', height_mode: 'custom', ceiling_height_meters: 2.6, floor_elevation_meters: 0, service_height_above_floor_meters: 2.6, mounting_defaults: { switch: 1.2 }, opening_defaults: null }

it('draws the plan as large as the Designer sees it', () => {
  const plan = planOf({ width: 1000, height: 800, draft, sizes })
  expect(plan.scene.unitsPerMeter).toBe(1) // 1000 dots are 10 m
  expect(plan.scene.ceilingElevation).toBeCloseTo(2.6)
  expect(plan.estimated).toBe(false)
  expect(plan.scene).toEqual(buildPlanScene(plan.draft, 1000, 800, plan.presentations, sizes))
})
it('says that sizes are estimates when they are, or when there is no scale', () => {
  const estimated = change => planOf({ width: 1000, height: 800, draft, sizes: change && { ...sizes, ...change } }).estimated
  expect([{ estimated: true }, { height_basis: 'assumed' }, { pixels_per_meter: null }, undefined].map(estimated)).toEqual([true, true, true, true])
  expect(planOf({ width: 1000, height: 800, draft }).scene.unitsPerMeter).toBe(.25)
})
it('says where wires leave for another floor', () => {
  const passages = change => planOf({ width: 1000, height: 800, draft, sizes, ...change }).passages
  expect(passages({ passages: [{ x: 40, y: 100, floor_name: 'Basement' }, { x: 60, y: 100, floor_name: null }] }))
    .toEqual([{ x: 40, y: 100, floor: 'Basement', text: 'To Basement' }, { x: 60, y: 100, floor: 'another floor', text: 'To another floor' }])
  expect(passages()).toEqual([]) // A plan without such wires.
})
