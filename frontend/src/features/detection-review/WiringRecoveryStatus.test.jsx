/* @vitest-environment jsdom */
import {cleanup,render,screen,fireEvent} from '@testing-library/react'
import {afterEach,it,expect,vi} from 'vitest'
import {WiringRecoveryStatus} from './WiringRecoveryStatus.jsx'
import {WireJunctionEditor} from './WireJunctionEditor.jsx'
afterEach(cleanup)
it('says how many wires could be followed and why not the others, and never that a wire is absent',()=>{
  const devices=[{symbol_id:'symbol-0001',state:'observed_recovered'},{symbol_id:'symbol-0002',state:'no_usable_observed_path',reason:'no_supported_path_after_search'},{symbol_id:'symbol-0003',state:'no_usable_observed_path',reason:'a_new_reason'}]
  const {rerender}=render(<WiringRecoveryStatus titles={{'symbol-0002':'Kitchen outlet'}} report={{devices,unassessed_devices:2}} />)
  expect(screen.getByText(/followed the wires of 1 of 5 devices/).textContent).toMatch(/A wire it missed can still be there/)
  fireEvent.click(screen.getByText('The devices it could not follow'))
  expect(screen.getAllByRole('listitem').map(item=>item.textContent)).toEqual(['Kitchen outlet: no line to it was found','A device that is gone: not clear'])
  expect(screen.getByText('It stopped before the last 2.')).toBeTruthy()
  rerender(<WiringRecoveryStatus report={{devices:[]}} />)
  expect(screen.getByText(/found no wires to follow/).textContent).toMatch(/can still be there/)
  expect(screen.queryByText('The devices it could not follow')).toBeNull()
})
it('changes the corners and joins of a wire only when asked',()=>{
  const wire={id:'segment-0001',disposition:'added',points:[{x:0,y:0},{x:30,y:0},{x:30,y:20}],junction_attachments:[{junction_id:'junction-0001',point_index:0}]}
  const other={id:'segment-0002',disposition:'added',points:[{x:0,y:0},{x:0,y:40}],junction_attachments:[{junction_id:'junction-0001',point_index:0}]}
  const draft={symbols:[],wirings:[wire,other]},before=structuredClone(draft),edit=vi.fn()
  render(<WireJunctionEditor wire={wire} onEdit={edit} />)
  expect(edit).not.toHaveBeenCalled()
  const result=()=>edit.mock.calls.at(-1)[0](draft).wirings[0]
  fireEvent.click(screen.getByRole('button',{name:'Take it off the other wire'}))
  expect(result().junction_attachments).toEqual([])
  fireEvent.click(screen.getByRole('button',{name:'Add a corner after it'}))
  expect(result().points).toHaveLength(4)
  fireEvent.change(screen.getByLabelText('Corners'),{target:{value:'1'}})
  expect(screen.queryByRole('button',{name:'Take it off the other wire'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Remove it'}))
  expect(result().points).toEqual([{x:0,y:0},{x:30,y:20}])
  expect(draft).toEqual(before)
})
