/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { workflowRequest } from '../../api/clientWorkflow.js'
import { LandingPage } from './LandingPage.jsx'
import { HOUSE_VIEW, PLAN, PLAN_TILT, housePoint, planPoint } from './house.js'

vi.mock('../../api/auth.js', () => ({ beginOAuthSignIn: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const open = (props) => render(<LandingPage authEnabled session={{ status: 'unauthenticated' }} {...props}/>)
const demo = () => within(document.getElementById('try'))
const files = () => within(screen.getByLabelText('Files you receive').closest('section'))
const press = (name) => fireEvent.click(demo().getByRole('button', { name }))
const show = (area, name) => { const tab = area.getByRole('tab', { name }); tab.focus(); fireEvent.keyDown(tab, { key: 'Enter' }) }
const count = (name) => demo().getByText(name, { selector: 'dt' }).nextElementSibling.textContent

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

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

  it('lets only the view on screen be used', () => {
    open()
    expect(screen.getByTestId('solid-house').hasAttribute('inert')).toBe(true)
    show(demo(), '3D view')
    expect(screen.getByTestId('solid-house').hasAttribute('inert')).toBe(false)
    expect(screen.getByTestId('flat-plan').hasAttribute('inert')).toBe(true)
  })

  it('has no lamp in 3D for a light that was removed', () => {
    open()
    const lamps = () => within(screen.getByTestId('solid-house')).getAllByRole('button').map((lamp) => lamp.getAttribute('aria-label'))
    expect(lamps()).toHaveLength(5)
    fireEvent.click(demo().getByRole('button', { name: 'Check the light in the bathroom' }))
    press('Remove it')
    expect(lamps()).toHaveLength(4)
    expect(lamps()).not.toContain('Light in the bathroom')
    press('Start again')
    expect(lamps()).toHaveLength(5)
  })

  it('switches a light on in every picture of the house', () => {
    open()
    const lamps = () => screen.getAllByRole('button', { name: 'Light in the kitchen' }).map((lamp) => lamp.getAttribute('aria-pressed'))
    expect(lamps()).toEqual(['false', 'false'])
    fireEvent.click(screen.getAllByRole('button', { name: 'Light in the kitchen' })[0])
    expect(lamps()).toEqual(['true', 'true'])
  })

  it('tilts the plan exactly onto the floor of the house', () => {
    const [moveX, moveY] = PLAN_TILT.match(/translate\((.*?)%,(.*?)%\)/).slice(1).map(Number)
    const [a, b, c, d] = PLAN_TILT.match(/matrix\((.*?)\)/)[1].split(',').map(Number)
    for (const [x, y] of [[0, 0], [11, 0], [11, 8], [0, 8], [7.25, 7]]) {
      const [px, py] = planPoint(x, y), [hx, hy] = housePoint(x, y)
      expect(((a * px + c * py) / PLAN.width) * 100 + moveX).toBeCloseTo(((hx - HOUSE_VIEW.x) / HOUSE_VIEW.width) * 100, 1)
      expect(((b * px + d * py) / PLAN.height) * 100 + moveY).toBeCloseTo(((hy - HOUSE_VIEW.y) / HOUSE_VIEW.height) * 100, 1)
    }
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
    expect(document.activeElement).toBe(done.parentElement)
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
