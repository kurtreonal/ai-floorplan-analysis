/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchBOM, downloadBOM, downloadDraftBOM } from '../../api/bom.js'
import { BOMPanel } from './BOMPanel.jsx'
import { listProjectPrices, removeProjectPrices, uploadAutomaticPrices } from '../../api/projectPricing.js'
vi.mock('../../api/bom.js', () => ({ fetchBOM: vi.fn(), downloadBOM: vi.fn(), downloadDraftBOM:vi.fn() }))
vi.mock('../../api/projectPricing.js',()=>({uploadAutomaticPrices:vi.fn(),removeProjectPrices:vi.fn(),listProjectPrices:vi.fn().mockResolvedValue([])}))
vi.mock('../../api/itemPricing.js',()=>({fetchItemPrices:vi.fn(),previewItemPrices:vi.fn(),applyItemPrices:vi.fn()}))
// resetAllMocks clears the factory default, so restore it before every test.
beforeEach(() => { listProjectPrices.mockResolvedValue([]) })
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals() })
it('keeps measurement details out of the BOM and shows one small warning',async()=>{
  const planning={items:[{kind:'path',name:'Wire/cable',quantity:10,unit:'meter',pricing_state:'measurement_incomplete',missing_vertical_inputs:['device-1: save device mounting height for the connected drop/rise']}],priced_subtotals:{},unpriced_items:1,basis:['Technical basis'],missing_inputs:['Technical scale note'],conduit_materials:[]}
  fetchBOM.mockResolvedValue({planning})
  const before=JSON.stringify(planning)
  render(<BOMPanel projectId={1} floorPlanId={3}/>)
  expect(await screen.findByText('Some items still need a price or a length, so the total is not complete.')).toBeTruthy()
  expect(screen.queryByText('Connected · drop/rise inputs needed')).toBeNull()
  expect(screen.queryByText('Calculation basis')).toBeNull()
  expect(screen.queryByText('Optional material and measurement overrides')).toBeNull()
  expect(screen.queryByText('Technical scale note')).toBeNull()
  expect(screen.queryByText('device-1: save device mounting height for the connected drop/rise')).toBeNull()
  expect(screen.getByRole('table').querySelector('tfoot').textContent).toBe('Total—')
  expect(JSON.stringify(planning)).toBe(before)
})

it('says which materials are listed, for one plan and for the whole project',async()=>{
  const planning={items:[],priced_subtotals:{},unpriced_items:0,basis:[],conduit_materials:[],layout_type:null}
  fetchBOM.mockResolvedValue({planning})
  render(<BOMPanel projectId={1} floorPlanId={3}/>)
  expect(await screen.findByText(/^This plan has no layout type yet, so the list has everything\./)).toBeTruthy()
  cleanup()
  // A project has no layout type of its own here, but each of its plans can have one.
  render(<BOMPanel projectId={1}/>)
  expect(await screen.findByText(/^Each plan lists the materials for its own layout type\./)).toBeTruthy()
  expect(screen.queryByText(/so the list has everything/)).toBeNull()
  expect(screen.queryByText(/left out/)).toBeNull()
  cleanup()
  // A switch on a Power plan: the total has no price for it, so the page says that it is missing.
  fetchBOM.mockResolvedValue({planning:{...planning,layout_type:'power',excluded_device_groups:2}})
  render(<BOMPanel projectId={1} floorPlanId={3}/>)
  expect(await screen.findByText(/Some devices are of another layout type, so they are left out\./)).toBeTruthy()
})

it('explicitly separates saved BOM quantities when the canvas has unsaved edits',async()=>{
  fetchBOM.mockResolvedValue({planning:{items:[],priced_subtotals:{},unpriced_items:0,basis:[],conduit_materials:[]}})
  render(<BOMPanel projectId={1} floorPlanId={3} unsaved />)
  expect(screen.getByText('This list shows the last saved plan. Save your changes to update it.')).toBeTruthy()
  expect(await screen.findByText('No saved devices or wiring yet.')).toBeTruthy()
})
it('automatically applies uploaded client prices without review or selection and refreshes the same compact table', async () => {
  const item={item_key:'a'.repeat(64),kind:'device',item_kind:'device',class_id:1,name:'Outlet',quantity:1,unit:'piece',material_id:3,unit_price:'100',currency:'PHP',line_total:'100',pricing_state:'priced',compatible_prices:['Quote:2']}
  fetchBOM.mockResolvedValue({planning:{sources:[{floor_id:2}],items:[item],priced_subtotals:{PHP:'100'},unpriced_items:0,basis:[],
    conduit_materials:[{id:9,name:'Conduit',unit:'meter',unit_price:10,currency:'PHP'}]}})
  uploadAutomaticPrices.mockResolvedValue({price_version_id:7,applied:1,skipped:[],skipped_rows:[]})
  const draft = {candidate_run_id:'test',symbols:[{id:'symbol-0001',center:{x:20,y:30}}]}
  const before = JSON.stringify(draft)
  render(<BOMPanel projectId={1} floorPlanId={3} processingJobId={4} designer draftPreview={draft} />)
  await screen.findByRole('table')
  const file=new File(['test'],'synthetic.xlsx')
  const previous = fetchBOM.mock.calls.length
  fireEvent.change(screen.getByLabelText('Upload client BOM file'),{target:{files:[file]}})
  await screen.findByText('1 item now has the client’s price.', {}, {timeout:5000}) // slow on a busy PC
  expect(await screen.findAllByRole('table')).toHaveLength(1)
  await waitFor(() => expect(fetchBOM.mock.calls.length).toBe(previous+1))
  expect(fetchBOM).toHaveBeenLastCalledWith(1,expect.objectContaining({floorPlanId:3,processingJobId:4}))
  expect(JSON.stringify(draft)).toBe(before)
  expect(uploadAutomaticPrices).toHaveBeenCalledWith(1,file,expect.objectContaining({floorId:2,requestId:expect.any(String)}))
  expect(screen.queryByText('Use imported prices')).toBeNull()
  expect(screen.queryByText('Check mappings')).toBeNull()
  expect(screen.queryByRole('checkbox')).toBeNull()
})

it('asks in the page before it removes the client’s prices, and shows a problem there', async () => {
  fetchBOM.mockResolvedValue({planning:{items:[],sources:[{floor_id:2}],priced_subtotals:{},unpriced_items:0,basis:[],conduit_materials:[]}})
  listProjectPrices.mockResolvedValue([{id:7,project_id:1,filename:'client.csv'}])
  removeProjectPrices.mockRejectedValueOnce(Object.assign(new Error('The prices could not be removed.'),{status:409})).mockResolvedValueOnce(undefined)
  render(<BOMPanel projectId={1} floorPlanId={3} designer/>)
  await screen.findByText('No saved devices or wiring yet.')
  const open=async()=>fireEvent.click(await screen.findByRole('button',{name:'Remove it'}))
  await open()
  fireEvent.click(within(screen.getByRole('alertdialog',{name:'Remove the client’s price list?'})).getByRole('button',{name:'Cancel'}))
  expect(removeProjectPrices).not.toHaveBeenCalled()
  await open()
  fireEvent.click(screen.getByRole('button',{name:'Remove the list'}))
  expect((await screen.findByRole('alert')).textContent).toBe('The prices could not be removed.')
  fireEvent.click(screen.getByRole('button',{name:'Remove the list'}))
  await waitFor(()=>expect(screen.queryByRole('alertdialog')).toBeNull())
  expect(screen.queryByText('The client’s price list is in use.')).toBeNull()
  await waitFor(() => expect(document.activeElement.textContent).toBe('Add the client’s prices'))
})

it('keeps the problem of an upload on the page, not in the question about removing', async () => {
  fetchBOM.mockResolvedValue({planning:{items:[],sources:[{floor_id:2}],priced_subtotals:{},unpriced_items:0,basis:[],conduit_materials:[]}})
  listProjectPrices.mockResolvedValue([{id:7,project_id:1,filename:'client.csv'}])
  uploadAutomaticPrices.mockRejectedValueOnce(Object.assign(new Error('This file has no prices.'),{status:422}))
  render(<BOMPanel projectId={1} floorPlanId={3} designer/>)
  await screen.findByText('No saved devices or wiring yet.')
  fireEvent.change(screen.getByLabelText('Upload client BOM file'),{target:{files:[new File(['x'],'empty.csv')]}})
  expect((await screen.findByRole('alert')).textContent).toBe('This file has no prices.')
  fireEvent.click(screen.getByRole('button',{name:'Remove it'}))
  expect(within(screen.getByRole('alertdialog')).queryByText('This file has no prices.')).toBeNull()
  expect(screen.getByText('This file has no prices.')).toBeTruthy()
})

it('exposes one upload in workspace and cost estimation only for Designers', () => {
  fetchBOM.mockReturnValue(new Promise(() => {}))
  const view = render(<BOMPanel projectId={1} floorPlanId={3} designer={false} />)
  expect(screen.queryByRole('button',{name:'Add the client’s prices',exact:true})).toBeNull()
  view.rerender(<BOMPanel projectId={1} designer />)
  expect(screen.getAllByRole('button',{name:'Add the client’s prices',exact:true})).toHaveLength(1)
})

it('alphabetizes compact rows without changing the source prices or identities',async()=>{
  const planning={items:[{kind:'device',class_id:2,name:'Switch',quantity:2,unit:'piece',unit_price:'7',currency:'PHP',line_total:'14'},
    {kind:'device',class_id:1,name:'Lamp',quantity:3,unit:'piece',unit_price:'5',currency:'PHP',line_total:'15'}],
    priced_subtotals:{PHP:'29'},unpriced_items:0,basis:[],catalog_materials:2,
    conduit_materials:[{id:10,name:'Tube 10',unit:'meter',unit_price:10,currency:'PHP'},{id:2,name:'Tube 2',unit:'meter',unit_price:2,currency:'PHP'}],
    wire_materials:[{id:11,name:'Z wire',unit:'meter',unit_price:11,currency:'PHP'},{id:1,name:'A wire',unit:'meter',unit_price:1,currency:'PHP'}]}
  const before=JSON.stringify(planning)
  fetchBOM.mockResolvedValue({planning})
  render(<BOMPanel projectId={1} floorPlanId={3} />)
  await screen.findByRole('table')
  expect(Array.from(screen.getByRole('table',{name:'Draft bill of materials'}).querySelectorAll('tbody tr:not(.bom-layout-heading)')).map(row=>row.cells[0].textContent)).toEqual(['Lamp','Switch'])
  expect(JSON.stringify(planning)).toBe(before)
})
it('downloads the saved estimate only when there is one', async () => {
  fetchBOM.mockResolvedValue({ planning: { items: [{ kind: 'device', class_id: 1, name: 'Switch', quantity: 3, unit: 'piece', line_total: null, pricing_state: 'price_required' }], priced_subtotals: {}, unpriced_items: 1, basis: [], catalog_materials: 1 } })
  downloadBOM.mockResolvedValue(new Blob(['saved prices']))
  URL.createObjectURL = vi.fn(() => 'blob:test'); URL.revokeObjectURL = vi.fn()
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const view = render(<BOMPanel projectId={1} estimate={null} />)
  expect((await screen.findAllByText('Switch')).length).toBeGreaterThan(0)
  expect(screen.queryByText('Download the saved estimate')).toBeNull()
  view.rerender(<BOMPanel projectId={1} estimate={{ id: 8, version_number: 2 }} />)
  fireEvent.click(screen.getByText('Download the saved estimate'))
  await waitFor(() => expect(click).toHaveBeenCalled())
  expect(downloadBOM).toHaveBeenCalledWith(1, 8, expect.objectContaining({ signal: expect.any(AbortSignal) }))
  click.mockRestore()
})
it('automatically shows priced draft devices and missing scale without approval controls', async () => {
  fetchBOM.mockResolvedValue({planning:{items:[{kind:'device',class_id:1,name:'Lamp',quantity:2,unit:'piece',unit_price:'10',currency:'PHP',line_total:'20',pricing_state:'priced'},
    {kind:'path',path_id:'segment-0001',name:'Ceiling conduit',quantity:200,unit:'source pixel',line_total:null,pricing_state:'scale_required'}],
    priced_subtotals:{PHP:'20'},unpriced_items:1,basis:['Count active devices.'],catalog_materials:12}})
  downloadDraftBOM.mockResolvedValue(new Blob(['DRAFT BOM']))
  URL.createObjectURL=vi.fn(()=> 'blob:draft'); URL.revokeObjectURL=vi.fn()
  const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{})
  const view=render(<BOMPanel projectId={1} floorPlanId={3} processingJobId={4} />)
  await screen.findByText('Lamp')
  const table = screen.getByRole('table',{name:'Draft bill of materials'})
  expect(table.closest('[aria-label="Draft material costs"]').tabIndex).toBe(0)
  expect(within(table.querySelector('thead')).getAllByRole('columnheader')).toHaveLength(4)
  expect(table.querySelector('tfoot').textContent).toContain('Priced so far')
  expect(table.querySelector('tfoot').textContent).toContain('₱20.00')
  // An unscaled path shows measurement actions, never its source-pixel count as a quantity.
  const pathRow=screen.getByText('Wiring path segment-0001').closest('tr')
  expect(pathRow.cells[1].textContent).not.toMatch(/200|pixel/)
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(screen.getByText(/so the total is not complete/)).toBeTruthy()
  fireEvent.click(screen.getByText('Download for Excel'))
  await waitFor(()=>expect(click).toHaveBeenCalled())
  expect(downloadDraftBOM).toHaveBeenCalledWith(1,expect.objectContaining({floorPlanId:3,processingJobId:4}))
  view.rerender(<BOMPanel projectId={1} floorPlanId={3} processingJobId={4} refreshKey={2} />)
  await waitFor(()=>expect(fetchBOM).toHaveBeenCalledTimes(2))
  click.mockRestore()
})

it('keeps scope and authorization while removing calculator controls',async()=>{
  fetchBOM.mockResolvedValue({planning:{items:[],priced_subtotals:{},unpriced_items:0,basis:[],sources:[{floor_id:2}]}})
  const view=render(<BOMPanel projectId={1} floorPlanId={3} designer />)
  await screen.findByText('No saved devices or wiring yet.')
  expect(screen.queryByLabelText('Conduit product for this draft')).toBeNull()
  expect(screen.queryByLabelText('Paper metadata (not calibration)')).toBeNull()
  expect(screen.queryByLabelText('Wire / cable product for this draft')).toBeNull()
  expect(screen.queryByText('Calculation basis')).toBeNull()
  view.rerender(<BOMPanel projectId={2} floorPlanId={5} designer />)
  await waitFor(()=>expect(fetchBOM).toHaveBeenLastCalledWith(2,expect.objectContaining({floorPlanId:5})))
  expect(fetchBOM.mock.calls.at(-1)[1].conduitMaterialId).toBeUndefined()
})
