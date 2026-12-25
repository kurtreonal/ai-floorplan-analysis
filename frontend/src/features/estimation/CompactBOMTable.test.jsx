/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CompactBOMTable } from './CompactBOMTable.jsx'
afterEach(cleanup)

it('shows zero known-cost subtotals without inventing currency before any prices exist',()=>{
  render(<CompactBOMTable planning={{items:[],display_groups:[],cost_summary:{incomplete:true,currencies:{},
    known_costs_without_currency:{devices:'0',conduit:'0',wire:'0',total:'0'}}}}/> )
  const footer=screen.getByRole('table').querySelector('tfoot')
  expect(footer.rows).toHaveLength(4)
  expect(footer.textContent).toContain('Total so far, not complete0.00')
  expect(footer.textContent).not.toContain('PHP')
})

it('keeps known subtotals and a numeric total visible while other costs are missing',()=>{
  render(<CompactBOMTable planning={{items:[],display_groups:[],cost_summary:{incomplete:true,currencies:{
    PHP:{devices:'14445',conduit:'500',wire:'240',total:'15185'},
    USD:{devices:'0',conduit:'0',wire:'0',total:'0'},
  }}}}/> )
  const footer=screen.getByRole('table').querySelector('tfoot')
  expect(footer.rows).toHaveLength(8)
  expect(footer.textContent).toContain('Devices₱14,445.00')
  expect(footer.textContent).toContain('Conduit₱500.00')
  expect(footer.textContent).toContain('Wire₱240.00')
  expect(footer.textContent).toContain('Total so far, not complete₱15,185.00')
  expect(footer.textContent).toContain('Total so far, not complete$0.00')
})

it('shows server-grouped quantities and costs with only a reference dropdown',()=>{
  const planning={items:[],unpriced_items:0,priced_subtotals:{PHP:'50'},display_groups:[{
    key:'lamps',kind:'device',name:'Lamp',members:[{id:'symbol-0001',floor_plan_id:1},{id:'symbol-0002',floor_plan_id:1}],
    components:[{quantity:'2',unit:'piece',unit_price:'25',currency:'PHP'}],costs:{PHP:'50'},incomplete:false}]}
  const before=JSON.stringify(planning)
  render(<CompactBOMTable planning={planning}/>)
  const row=screen.getByRole('table').querySelector('tbody tr:not(.bom-layout-heading)')
  expect(row.textContent).toContain('2 pcs')
  expect(row.cells[3].textContent).toBe('₱50.00')
  const refs=screen.getByRole('combobox',{name:'Which devices, Lamp'})
  expect(Array.from(refs.options).map(option=>option.textContent)).toEqual(['All 2 devices','Device 1, Plan 1','Device 2, Plan 1'])
  expect(screen.queryByText('Calculation basis')).toBeNull()
  expect(screen.getByRole('table').querySelector('tfoot').textContent).toBe('Total₱50.00')
  expect(JSON.stringify(planning)).toBe(before)
})

it('pairs conduit and cable, displays combined backend costs and keeps currencies separate',()=>{
  render(<CompactBOMTable planning={{items:[],unpriced_items:1,priced_subtotals:{PHP:296,USD:5},display_groups:[{
    key:'paths',kind:'path',name:'Wiring paths',members:[{id:'segment-0001'},{id:'segment-0002'}],
    components:[{material_kind:'conduit',quantity:8,unit:'meter',unit_price:25,currency:'PHP'},
      {material_kind:'wire',quantity:8,unit:'meter',unit_price:12,currency:'PHP'}],
    costs:{PHP:296},incomplete:false}]}}/>)
  const row=screen.getByRole('table').querySelector('tbody tr:not(.bom-layout-heading)')
  expect(row.cells[3].textContent).toBe('₱296.00')
  expect(within(row).getByRole('combobox').options).toHaveLength(3)
  // Conduit and wire stand on their own lines, each with its length and its price.
  expect(Array.from(screen.getByRole('table').querySelectorAll('.bom-part')).map(part=>Array.from(part.cells).map(cell=>cell.textContent))).toEqual([['Conduit','8 mtrs','₱25.00',''],['Wire','8 mtrs','₱12.00','']])
  const footer=screen.getByRole('table').querySelector('tfoot')
  expect(footer.rows).toHaveLength(2)
  expect(footer.textContent).toContain('Priced so far₱296.00')
  expect(footer.textContent).toContain('Priced so far$5.00')
})

it('names a reference by its plan name when the planning sources carry one (panel audit A-14)',()=>{
  const planning={items:[],unpriced_items:0,priced_subtotals:{PHP:'50'},sources:[{floor_plan_id:1,floor_plan_name:'Ground floor – Power layout'}],display_groups:[{
    key:'lamps',kind:'device',name:'Lamp',members:[{id:'symbol-0001',floor_plan_id:1},{id:'symbol-0002',floor_plan_id:1}],
    components:[{quantity:'2',unit:'piece',unit_price:'25',currency:'PHP'}],costs:{PHP:'50'},incomplete:false}]}
  render(<CompactBOMTable planning={planning}/>)
  const refs=screen.getByRole('combobox',{name:'Which devices, Lamp'})
  expect(Array.from(refs.options).map(option=>option.textContent)).toEqual(['All 2 devices','Device 1, Ground floor – Power layout','Device 2, Ground floor – Power layout'])
})

it('says what is missing beside the item, and never shows drawing pixels as a length',()=>{
  const onEditScale=vi.fn(),onEditProduct=vi.fn()
  render(<CompactBOMTable planScope={1} onEditScale={onEditScale} onEditMaterials={vi.fn()} onEditProduct={onEditProduct} planning={{project_id:1,items:[],unpriced_items:2,priced_subtotals:{},sources:[{floor_plan_id:1,floor_id:2,processing_job_id:3}],display_groups:[
    {key:'lamp',kind:'device',name:'Lamp',members:[{id:'symbol-0001',floor_plan_id:1}],components:[{quantity:'1',unit:'piece'}],costs:{},incomplete:true},
    {key:'wires',kind:'path',name:'Wires',members:[{id:'segment-0001',floor_plan_id:1}],components:[{material_kind:'conduit',quantity:200,unit:'source pixel',path_id:'segment-0001'}],costs:{},incomplete:true}]}}/>)
  const table=screen.getByRole('table')
  expect(table.textContent).not.toMatch(/200|pixel/)
  expect(within(table).getByText('Not measured')).toBeTruthy()
  expect(within(table).getAllByText('No price yet')).toHaveLength(2)
  expect(within(table).queryByRole('combobox')).toBeNull()
  fireEvent.click(within(table).getByRole('button',{name:'Set the scale'}))
  expect(onEditScale).toHaveBeenCalledWith('scale','segment-0001',[])
  fireEvent.click(within(table).getAllByRole('button',{name:'Edit on the plan'})[0])
  expect(onEditProduct).toHaveBeenCalledWith({kind:'symbol',id:'symbol-0001'},undefined)
})
