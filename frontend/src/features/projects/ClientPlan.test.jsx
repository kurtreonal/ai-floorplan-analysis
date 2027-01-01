/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ClientPlan } from './ClientPlan.jsx'

const seen = vi.hoisted(() => ({}))
vi.mock('../detection-review/PlanCanvas.jsx', () => ({ PlanCanvas: props => { seen.flat = props; return <p>Drawing</p> } }))
vi.mock('../viewer-3d/PlanView3D.jsx', () => ({ PlanView3D: props => { seen.solid = props; return <p>Building</p> } }))
afterEach(cleanup)

const sofa = { id: 'furniture-0001', kind: 'sofa', center: { x: 300, y: 300 }, turn_degrees: 0 }
const draft = { rooms: [], walls: [{ id: 'w', disposition: 'added', start: { x: 0, y: 100 }, end: { x: 1000, y: 100 } }], symbols: [], observed_wiring: [], generated_wiring: [] }
const publication = furniture => ({ project: { id: 1, name: 'Lakeside cottage' }, legend_artwork: {}, layouts: [{ id: 1, floor_name: 'Ground floor', version: 1, width: 1000, height: 800, draft: { ...draft, ...furniture && { furniture } }, sizes: { pixels_per_meter: 100, estimated: false, ceiling_height_meters: 2.6 } }] })
const note = () => screen.queryByText(/The furniture is only for show and is not in the cost/)

it('shows the furniture that the Designer placed, in 2D and in 3D, with nothing to change it', async () => {
  render(<ClientPlan publication={publication([sofa])}/>)
  await screen.findByText('Drawing')
  expect(seen.flat).toMatchObject({ readOnlyPresentation: true, furnitureScale: 100, draft: { furniture: [sofa] } })
  expect(Object.keys(seen.flat).filter(name => /^on[A-Z]/.test(name))).toEqual([])
  expect(note()).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '3D' }))
  await screen.findByText('Building')
  expect(seen.solid.scene.placedFurniture).toEqual([sofa]); expect(note()).toBeNull() // The 3D view says it itself.
})
it('says nothing about furniture on a plan without it', async () => {
  render(<ClientPlan publication={publication()}/>)
  await screen.findByText('Drawing')
  expect(note()).toBeNull()
})
