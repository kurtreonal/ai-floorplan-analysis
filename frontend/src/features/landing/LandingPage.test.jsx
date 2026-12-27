/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { workflowRequest } from '../../api/clientWorkflow.js'
import { LandingPage } from './LandingPage.jsx'
import { DEVICES, HOUSE, conduit, heightOf, onWall } from './house.js'

vi.mock('../../api/auth.js', () => ({ beginOAuthSignIn: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
// jsdom has no WebGL. This stands in for the 3D drawing, and shows what it was asked to draw.
vi.mock('./HouseCanvas.jsx', async () => {
  const { useEffect } = await import('react')
  return { default: function HouseCanvas({ devices, focus, start, onReady }) {
    useEffect(() => { onReady() }, []) // eslint-disable-line react-hooks/exhaustive-deps
    return <div data-testid={`canvas-${start}`} data-focus={focus ?? ''} data-devices={devices.map(({ id, kind }) => `${id} ${kind}`).join()}/>
  } }
})

const open = (props) => render(<LandingPage authEnabled session={{ status: 'unauthenticated' }} {...props}/>)
const demo = () => within(document.getElementById('try'))
const files = () => within(screen.getByLabelText('Files you receive').closest('section'))
const press = (name) => fireEvent.click(demo().getByRole('button', { name }))
const show = (area, name) => { const tab = area.getByRole('tab', { name }); tab.focus(); fireEvent.keyDown(tab, { key: 'Enter' }) }
const count = (name) => demo().getByText(name, { selector: 'dt' }).nextElementSibling.textContent

const with3D = () => {
  vi.stubGlobal('WebGL2RenderingContext', class {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({})
}

beforeEach(() => vi.clearAllMocks())
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })

// Panel audit A-09: the page describes what the app does today.
describe('what the page says', () => {
  it('claims nothing the app cannot do, and shows no price', () => {
    const { container } = open()
    const text = container.textContent
    for (const wrong of ['routes every wire run', 'the AI places', 'labor not included', 'permit-ready plan', '₱', 'PHP', 'Icons8'])
      expect(text).not.toContain(wrong)
    expect(text).toContain('The software reads your plan and suggests where the devices are.')
    expect(text).toContain('They are not permit-ready drawings.')
    show(files(), 'PDF report')
    expect(files().getByText('Prices are left out of this sample.')).toBeTruthy()
    expect(files().getAllByText('Not shown')).toHaveLength(4)
  })

  it('offers an account to a visitor, and the app to someone signed in', () => {
    open()
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('#/signin')
    for (const link of screen.getAllByRole('link', { name: 'Create an account' })) expect(link.getAttribute('href')).toBe('#/register')
    cleanup()
    open({ session: { status: 'authenticated' } })
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull()
    for (const link of screen.getAllByRole('link', { name: 'Open VED' })) expect(link.getAttribute('href')).toBe('#/app')
    cleanup()
    open({ authEnabled: false, session: null })
    expect(screen.queryByRole('link', { name: /Sign in|Create an account|Open VED/ })).toBeNull()
  })

  it('opens the phone menu, and closes it when a link is chosen', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Open the menu' }))
    const menu = screen.getByRole('navigation', { name: 'Phone menu' })
    fireEvent.click(within(menu).getByRole('link', { name: 'Questions' }))
    expect(screen.queryByRole('navigation', { name: 'Phone menu' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open the menu' }).getAttribute('aria-expanded')).toBe('false')
  })
})

describe('the sample plan', () => {
  it('counts a correction everywhere, and takes it back', () => {
    open()
    expect(demo().getByText('20 devices found')).toBeTruthy()
    press('Check the devices')
    expect(demo().getByText('2 devices need an answer')).toBeTruthy()
    expect([count('Outlets'), count('Switches'), count('Wiring length')]).toEqual(['9', '5', '89.1 m'])
    press('It is a switch')
    expect([count('Outlets'), count('Switches'), count('Wiring length')]).toEqual(['8', '6', '88.2 m'])
    expect(demo().getByText('Outlet changed to a switch.', { exact: false })).toBeTruthy()
    expect(within(files().getByRole('row', { name: /^Outlet/ })).getByText('8')).toBeTruthy()
    expect(files().getByText('88.2 m')).toBeTruthy()
    press('Undo')
    expect([count('Outlets'), count('Switches')]).toEqual(['9', '5'])
    expect(demo().queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('keeps the keyboard in the panel when the last question disappears', () => {
    open()
    press('Check the devices')
    const yes = demo().getByRole('button', { name: 'Yes, it is an outlet' })
    yes.focus(); fireEvent.click(yes)
    const second = demo().getByRole('button', { name: 'Yes, it is a light' })
    expect(document.activeElement).toBe(second)
    fireEvent.click(second)
    expect(document.activeElement).toBe(demo().getByRole('heading', { name: 'All devices are checked' }))
  })

  it('moves through the steps with the arrow keys', () => {
    open()
    const tab = demo().getByRole('tab', { name: 'Devices' })
    tab.focus(); fireEvent.keyDown(tab, { key: 'ArrowRight' })
    return waitFor(() => expect(demo().getByRole('tab', { name: 'Check' }).getAttribute('aria-selected')).toBe('true'))
  })

  it('keeps the plan out of the way of the keyboard in 3D', () => {
    open()
    expect(screen.getByTestId('flat-plan').hasAttribute('inert')).toBe(false)
    show(demo(), '3D view')
    expect(screen.getByTestId('flat-plan').hasAttribute('inert')).toBe(true)
  })
})

describe('the house in 3D', () => {
  it('shows a picture, and says so, in a browser without 3D', () => {
    open()
    expect(screen.getByRole('img', { name: 'Sample house at night, seen from above, with its wiring' })).toBeTruthy()
    show(demo(), '3D view')
    expect(demo().getByRole('img', { name: 'The sample house in 3D' })).toBeTruthy()
    expect(demo().getByText('This browser cannot show the 3D view, so this is a picture of the sample house.')).toBeTruthy()
    expect(demo().queryByRole('button', { name: /^Light in/ })).toBeNull()
  })

  it('has the corrections of the visitor, and no lamp for a light that was removed', async () => {
    with3D(); open()
    fireEvent.click(demo().getByRole('button', { name: 'Check the light in the bathroom' }))
    press('Remove it'); press('It is a switch')
    show(demo(), '3D view')
    const drawn = (await demo().findByTestId('canvas-plan')).dataset.devices
    expect(drawn).toContain('o7 switch')
    expect(drawn).not.toContain('l5')
    expect(demo().getAllByRole('button', { name: /^Light in/ }).map((lamp) => lamp.getAttribute('aria-label'))).toEqual(['Light in the bedroom 1', 'Light in the bedroom 2', 'Light in the living room', 'Light in the kitchen'])
  })

  it('switches a light in every house on the page', async () => {
    with3D(); open()
    show(demo(), '3D view')
    await screen.findByTestId('canvas-dark'); await screen.findByTestId('canvas-plan')
    const lamps = () => screen.getAllByRole('button', { name: 'Light in the kitchen' }).map((lamp) => lamp.getAttribute('aria-pressed'))
    expect(lamps()).toEqual(['true', 'true'])
    fireEvent.click(screen.getAllByRole('button', { name: 'Light in the kitchen' })[0])
    expect(lamps()).toEqual(['false', 'false'])
  })

  it('goes to a device and back to the whole house', async () => {
    with3D(); open()
    show(demo(), '3D view')
    const canvas = await demo().findByTestId('canvas-plan')
    press('Outlet')
    expect(DEVICES.find(({ id }) => id === canvas.dataset.focus)).toMatchObject({ kind: 'outlet', room: 'living' })
    expect(demo().getByRole('button', { name: 'Outlet' }).getAttribute('aria-pressed')).toBe('true')
    press('Whole house')
    expect(canvas.dataset.focus).toBe('')
  })

  it('puts every wall device on a wall, facing its own room', () => {
    for (const device of DEVICES.filter(({ kind }) => kind !== 'light')) {
      const { x, y, facing } = onWall(device)
      expect(Math.hypot(x - device.x, y - device.y), device.id).toBeLessThan(0.36)
      expect((device.x - x) * facing[0] + (device.y - y) * facing[1], device.id).toBeGreaterThan(0)
    }
  })

  it('runs the conduit along the ceiling and straight up and down, never through the room', () => {
    for (const device of DEVICES.filter(({ kind }) => kind !== 'panel')) {
      const line = conduit(device)
      line.slice(1).forEach((point, index) => {
        const moved = point.filter((value, axis) => Math.abs(value - line[index][axis]) > 0.01)
        expect(moved, device.id).toHaveLength(1)
        if (point[2] === line[index][2]) expect(point[2], device.id).toBe(HOUSE.ceiling)
      })
      expect(line[0][2]).toBe(1.6)
      expect(Math.abs(line.at(-1)[2] - heightOf(device)), device.id).toBeLessThan(0.1)
    }
  })
})

describe('a menu link', () => {
  const follow = (init) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'How it works' }), init)
  let jumps
  beforeEach(() => { vi.useFakeTimers(); jumps = []; Element.prototype.scrollIntoView = function () { jumps.push(this.id) }; window.history.replaceState(null, '', '#/') })
  afterEach(() => { delete Element.prototype.scrollIntoView; window.history.replaceState(null, '', '/') })

  it('covers the page with the name of the section, and jumps behind it', () => {
    open(); follow()
    expect(screen.getByTestId('wipe').textContent).toBe('How it works.')
    expect(jumps).toEqual([])
    act(() => vi.advanceTimersByTime(700))
    expect(jumps).toEqual(['how'])
    expect(window.location.hash).toBe('#how')
    expect(document.activeElement.id).toBe('how')
    act(() => vi.advanceTimersByTime(950))
    expect(screen.queryByTestId('wipe')).toBeNull()
  })

  it('goes only to the last link chosen', () => {
    open(); follow()
    act(() => vi.advanceTimersByTime(400))
    fireEvent.click(screen.getByRole('link', { name: 'Try a sample plan' }))
    expect(screen.getByTestId('wipe').textContent).toBe('Try a plan.')
    act(() => vi.advanceTimersByTime(1650))
    expect(jumps).toEqual(['try'])
  })

  it('jumps at once when the visitor asked for less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    open(); follow()
    expect(jumps).toEqual(['how'])
    expect(screen.queryByTestId('wipe')).toBeNull()
  })

  it('leaves opening in a new tab to the browser', () => {
    open(); follow({ ctrlKey: true })
    expect(screen.queryByTestId('wipe')).toBeNull()
  })
})

describe('the question form', () => {
  const form = () => within(screen.getByRole('form', { name: 'Ask VED a question' }))
  const fill = (values) => { for (const [label, value] of Object.entries(values)) fireEvent.change(form().getByLabelText(label), { target: { value } }) }
  const GOOD = { 'Your name': ' Mara Cruz ', 'Email address': 'mara@example.test', Subject: 'New house', Message: 'Can you plan a two-storey house?' }

  it('says what is missing and goes to the first problem', () => {
    open()
    fill({ 'Your name': 'Mara', Message: 'Too short' })
    fireEvent.click(form().getByRole('button', { name: 'Send message' }))
    expect(form().getAllByRole('alert').map((error) => error.textContent)).toEqual(['Enter an email address, for example mara@example.com.', 'Write what it is about.', 'Write at least 10 characters.'])
    expect(document.activeElement).toBe(form().getByLabelText('Email address'))
    expect(workflowRequest).not.toHaveBeenCalled()
  })

  it('sends the message, then offers another', async () => {
    workflowRequest.mockResolvedValueOnce({ message: 'Sent' })
    open()
    fill(GOOD)
    fireEvent.click(form().getByRole('button', { name: 'Send message' }))
    const done = await screen.findByRole('heading', { name: 'Your message was sent' })
    expect(done.parentElement.textContent).toContain('VED replies to mara@example.test.')
    await waitFor(() => expect(document.activeElement).toBe(done.parentElement))
    expect(workflowRequest).toHaveBeenCalledWith('/contact/public', { method: 'POST', body: { name: 'Mara Cruz', email: 'mara@example.test', subject: 'New house', message: 'Can you plan a two-storey house?', website: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Write another message' }))
    expect(form().getByLabelText('Email address').value).toBe('mara@example.test')
    expect(form().getByLabelText('Message').value).toBe('')
    expect(document.activeElement).toBe(form().getByLabelText('Subject'))
  })

  it('keeps the message when it cannot be sent', async () => {
    workflowRequest.mockRejectedValueOnce(new Error('Too many messages. Try again later.'))
    open()
    fill(GOOD)
    fireEvent.click(form().getByRole('button', { name: 'Send message' }))
    expect((await form().findByRole('alert')).textContent).toContain('Too many messages. Try again later.')
    expect(form().getByLabelText('Message').value).toBe(GOOD.Message)
  })
})
