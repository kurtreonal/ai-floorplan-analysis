/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { lazyPart } from '../lib/lazyPart.js'
import { PagePart } from './PagePart.jsx'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('shows the wire until the page is here', async () => {
  let arrive
  const Page = lazyPart(() => new Promise(resolve => { arrive = resolve }), 'Page')
  render(<PagePart place="plan" label="Opening the plan…"><Page/></PagePart>)
  expect(screen.getByRole('status').textContent).toContain('Opening the plan…')
  arrive({ Page: () => <p>The plan</p> })
  expect(await screen.findByText('The plan')).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
})

it('says when a page did not download, and lets another page open', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const Lost = lazyPart(() => Promise.reject(new Error('chunk file name')), 'Lost')
  const { rerender } = render(<PagePart place="plan" label="Opening the plan…"><Lost/></PagePart>)
  const problem = await screen.findByRole('alert')
  expect(problem.textContent).toContain('This page did not open')
  expect(problem.textContent).not.toContain('chunk')
  expect(screen.getByRole('button', { name: 'Load it again' })).toBeTruthy()
  rerender(<PagePart place="home" label="Opening the page…"><p>Home</p></PagePart>)
  expect(screen.getByText('Home')).toBeTruthy()
})
