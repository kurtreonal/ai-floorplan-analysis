// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle, AlertDialogTrigger } from './alert-dialog.jsx'
import { Alert, AlertTitle } from './alert.jsx'
import { Button } from './button.jsx'
import { Switch } from './checkbox.jsx'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './dialog.jsx'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './dropdown-menu.jsx'
import { Field, FieldError, FieldLabel } from './field.jsx'
import { Input } from './input.jsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs.jsx'

afterEach(cleanup)

it('interrupts a screen reader only for a problem', () => {
  render(<><Alert variant="destructive"><AlertTitle>The file could not be read.</AlertTitle></Alert><Alert variant="success"><AlertTitle>Plan sent.</AlertTitle></Alert></>)
  expect(screen.getByRole('alert').textContent).toBe('The file could not be read.')
  expect(screen.getByRole('status').textContent).toBe('Plan sent.')
})

it('labels a field and shows its error only when there is one', () => {
  const field = error => <Field><FieldLabel htmlFor="budget">Budget</FieldLabel><Input id="budget" aria-invalid={Boolean(error)} aria-describedby="budget-error" /><FieldError id="budget-error">{error}</FieldError></Field>
  const { rerender } = render(field(''))
  expect(screen.queryByRole('alert')).toBeNull()
  rerender(field('Enter an amount in numbers.'))
  expect(screen.getByLabelText('Budget').getAttribute('aria-invalid')).toBe('true')
  expect(screen.getByRole('alert').id).toBe('budget-error')
})

it('turns a switch on by its label', () => {
  const changed = vi.fn()
  render(<label>Dark theme<Switch onChange={event => changed(event.target.checked)} /></label>)
  fireEvent.click(screen.getByRole('switch', { name: 'Dark theme' }))
  expect(changed).toHaveBeenCalledWith(true)
})

it('moves between tabs with the arrow keys', () => {
  render(<Tabs defaultValue="plans"><TabsList aria-label="Project"><TabsTrigger value="plans">Plans</TabsTrigger><TabsTrigger value="costs">Costs</TabsTrigger></TabsList><TabsContent value="plans">Two plans</TabsContent><TabsContent value="costs">No costs yet</TabsContent></Tabs>)
  const plans = screen.getByRole('tab', { name: 'Plans' })
  fireEvent.focus(plans)
  fireEvent.keyDown(plans, { key: 'ArrowRight' })
  return screen.findByText('No costs yet').then(() => {
    expect(screen.getByRole('tab', { name: 'Costs' }).getAttribute('aria-selected')).toBe('true')
  })
})

it('closes a dialog with its named button and returns to the button that opened it', async () => {
  render(<Dialog><DialogTrigger asChild><Button>Change price</Button></DialogTrigger><DialogContent><DialogTitle>Change the price</DialogTitle><DialogDescription>Earlier estimates keep their price.</DialogDescription></DialogContent></Dialog>)
  const opener = screen.getByRole('button', { name: 'Change price' })
  opener.focus(); fireEvent.click(opener)
  expect(screen.getByRole('dialog', { name: 'Change the price' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  await vi.waitFor(() => expect(document.activeElement).toBe(opener))
})

it('opens a confirm dialog on the safe button and acts only on the other one', async () => {
  const remove = vi.fn()
  render(<AlertDialog><AlertDialogTrigger asChild><Button>Delete</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogTitle>Delete Garden studio?</AlertDialogTitle><AlertDialogDescription>The original files are kept.</AlertDialogDescription><AlertDialogFooter><AlertDialogCancel>Keep the project</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={remove}>Delete project</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  const keep = screen.getByRole('button', { name: 'Keep the project' })
  await vi.waitFor(() => expect(document.activeElement).toBe(keep))
  fireEvent.click(keep)
  expect(screen.queryByRole('alertdialog')).toBeNull(); expect(remove).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete project' }))
  expect(remove).toHaveBeenCalledOnce()
})

it('opens a menu from the keyboard and runs the chosen item', async () => {
  const choose = vi.fn()
  render(<DropdownMenu><DropdownMenuTrigger asChild><Button>More</Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem onSelect={choose}>Delete project</DropdownMenuItem></DropdownMenuContent></DropdownMenu>)
  fireEvent.keyDown(screen.getByRole('button', { name: 'More' }), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete project' }))
  expect(choose).toHaveBeenCalledOnce()
})
