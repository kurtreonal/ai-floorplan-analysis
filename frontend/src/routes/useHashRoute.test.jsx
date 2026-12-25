/* @vitest-environment jsdom */

import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { EDITOR_ACTIONS, parseProjectRoute } from './projectRoutes.js'
import { useHashRoute } from './useHashRoute.js'

const PLAN = '/app/projects/15/floors/2/floor-plans/81/interpretation/103'
/** The page that opens for an address in the browser. */
function opened(address) {
  window.location.hash = address
  const { result } = renderHook(() => useHashRoute())
  return parseProjectRoute(result.current)
}
afterEach(() => { cleanup(); window.location.hash = '' })

it('brings everything a link can ask of the plan editor from the address to the editor', () => {
  for (const action of EDITOR_ACTIONS) {
    expect(opened(`${PLAN}?measure=${action}&target=symbol-0002`)).toMatchObject({ view: 'demo-interpretation', floorPlanId: 81, measurementAction: action, measurementTarget: 'symbol-0002' })
    cleanup()
  }
})

it('drops what it does not know from the address', () => {
  expect(opened(`${PLAN}?measure=delete-everything&target=<b>`)).toEqual({ view: 'demo-interpretation', projectId: 15, projectFloorId: 2, floorPlanId: 81, processingJobId: 103 })
})
