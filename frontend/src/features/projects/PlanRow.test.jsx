/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cancelProcessingJob, fetchProcessingJob, ProcessingJobApiError, startFloorPlanProcessing } from '../../api/processingJobs.js'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { PlanRow } from './PlanRow.jsx'
import { PROCESSING_POLL_INTERVAL_MS } from './usePlanReading.js'

vi.mock('../../api/processingJobs.js', async () => ({ ...await vi.importActual('../../api/processingJobs.js'), cancelProcessingJob: vi.fn(), fetchProcessingJob: vi.fn(), startFloorPlanProcessing: vi.fn() }))
// Reading a plan starts only after VED knows what the plan shows.
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))

const PLAN = { id: 42, project_floor_id: 9, original_filename: 'house-plan.png', history: [], latest_job: null, submission: null }
const job = (status, progress = 0, errorMessage = null) => ({ job_id: 31, type: 'floor_plan_analysis', status, progress, error_message: errorMessage })
const error = (status, message = 'private server detail', id) => new ProcessingJobApiError(message, status, 'SAFE_CODE', id)
const button = name => screen.queryByRole('button', { name })

function show(props = {}, plan = {}) {
  const given = { project: { id: 15 }, canEdit: true, onAct: vi.fn(), onChanged: vi.fn(), ...props }
  return { ...render(<ul><PlanRow {...given} plan={{ ...PLAN, ...plan }}/></ul>), ...given }
}
const settle = () => act(async () => {})
const wait = time => act(async () => { await vi.advanceTimersByTimeAsync(time) })
const nextPoll = () => wait(PROCESSING_POLL_INTERVAL_MS)
async function press(name) { fireEvent.click(button(name)); await settle() }
async function start() { startFloorPlanProcessing.mockResolvedValueOnce({ job_id: 31, status: 'queued' }); await press('Find the devices') }
const openMenu = () => fireEvent.keyDown(button('More for house-plan.png'), { key: 'Enter' })

beforeEach(() => { workflowRequest.mockResolvedValue({ layout_type: 'lighting' }); cancelProcessingJob.mockReset() })
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); window.location.hash = '' })

describe('starting to read a plan', () => {
  it('says that the plan was not read yet and offers to start', () => {
    show()
    expect(screen.getByText('Not read yet')).toBeTruthy()
    expect(button('Find the devices')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'house-plan.png' })).toBeNull()
  })

  it('starts only this plan, with an abort signal, and tells the page', async () => {
    const { onChanged } = show()
    await start()
    expect(startFloorPlanProcessing).toHaveBeenCalledWith(42, { signal: expect.any(AbortSignal) })
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('reads one page when a page is given', async () => {
    startFloorPlanProcessing.mockResolvedValueOnce({ job_id: 31, status: 'queued' })
    show(); openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Find the devices on one page' }))
    fireEvent.change(await screen.findByLabelText(/^Page/), { target: { value: '2' } })
    await press('Find them')
    expect(startFloorPlanProcessing).toHaveBeenCalledWith(42, { signal: expect.any(AbortSignal), pageNumber: 2 })
  })

  it('asks what the plan shows first when that is missing', async () => {
    workflowRequest.mockResolvedValue({ layout_type: null })
    const { onAct } = show()
    await press('Find the devices')
    expect(onAct).toHaveBeenCalledWith('layout')
    expect(startFloorPlanProcessing).not.toHaveBeenCalled()
    expect(screen.getByText('Choose what the plan shows first, then try again.')).toBeTruthy()
  })

  it('locks repeated starts while the request is pending', async () => {
    let answer
    startFloorPlanProcessing.mockReturnValue(new Promise(resolve => { answer = resolve }))
    show()
    const first = button('Find the devices')
    fireEvent.click(first); fireEvent.click(first)
    expect(screen.getByText('Starting')).toBeTruthy()
    expect(button('Find the devices')).toBeNull()
    await settle()
    expect(startFloorPlanProcessing).toHaveBeenCalledTimes(1)
    await act(async () => answer({ job_id: 31, status: 'queued' }))
  })

  it('shows a waiting reading with the progress the server gave', async () => {
    show(); await start()
    expect(screen.getByText('Waiting to be read')).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Progress for house-plan.png' }).value).toBe(0)
  })

  it('follows a reading that was already running (409)', async () => {
    vi.useFakeTimers()
    startFloorPlanProcessing.mockRejectedValueOnce(error(409, 'A job is already active.', 91))
    fetchProcessingJob.mockResolvedValueOnce(job('processing', 5))
    show(); await press('Find the devices')
    expect(screen.getByText('The software was already reading this plan.')).toBeTruthy()
    await nextPoll()
    expect(fetchProcessingJob).toHaveBeenCalledWith(91, expect.anything())
  })

  it('needs a manual retry when a 409 names no reading', async () => {
    startFloorPlanProcessing.mockRejectedValueOnce(error(409, 'raw conflict details'))
    show(); await press('Find the devices')
    expect(screen.getByRole('alert').textContent).toMatch(/its progress could not be opened/)
    expect(screen.queryByText(/raw conflict details/)).toBeNull()
    expect(button('Try again')).toBeTruthy()
  })

  it.each([
    [403, 'private server detail', 'You are not authorized to start this.'],
    [404, 'private server detail', 'This floor plan is no longer available.'],
    [503, 'private server detail', 'The software is temporarily unavailable. Try again.'],
    // For 422 the API module passes on only the documented public message.
    [422, 'Choose a layout type for this plan first.', 'Choose a layout type for this plan first.'],
    [422, '', 'Choose what the plan shows first.'],
  ])('shows a safe message when the start fails with %s', async (status, message, expected) => {
    startFloorPlanProcessing.mockRejectedValueOnce(error(status, message))
    show(); await press('Find the devices')
    expect(screen.getByRole('alert').textContent).toBe(expected)
    expect(screen.queryByText('private server detail')).toBeNull()
  })

  it('goes to sign-in when the session ended', async () => {
    startFloorPlanProcessing.mockRejectedValueOnce(error(401, 'raw OAuth detail'))
    show(); await press('Find the devices')
    expect(window.location.hash).toBe('#/signin?reason=session-expired')
    expect(screen.queryByText('raw OAuth detail')).toBeNull()
  })
})

describe('following a reading', () => {
  beforeEach(() => vi.useFakeTimers())

  it('waits the full interval, then asks about this reading', async () => {
    fetchProcessingJob.mockResolvedValueOnce(job('queued'))
    show(); await start()
    await wait(PROCESSING_POLL_INTERVAL_MS - 1)
    expect(fetchProcessingJob).not.toHaveBeenCalled()
    await wait(1)
    expect(fetchProcessingJob).toHaveBeenCalledWith(31, { signal: expect.any(AbortSignal) })
  })

  it('shows exactly the progress of the server and guesses nothing in between', async () => {
    fetchProcessingJob.mockResolvedValueOnce(job('processing', 37))
    show(); await start(); await nextPoll()
    expect(screen.getByText('Finding devices')).toBeTruthy()
    expect(screen.getByRole('progressbar').value).toBe(37)
    await wait(PROCESSING_POLL_INTERVAL_MS - 1)
    expect(screen.getByText('37%')).toBeTruthy()
    expect(fetchProcessingJob).toHaveBeenCalledTimes(1)
  })

  it('never asks twice at the same time', async () => {
    fetchProcessingJob.mockReturnValue(new Promise(() => {}))
    show(); await start(); await wait(PROCESSING_POLL_INTERVAL_MS * 6)
    expect(fetchProcessingJob).toHaveBeenCalledTimes(1)
  })

  it('follows a reading that was already running when the page opened', async () => {
    fetchProcessingJob.mockResolvedValue(job('completed', 100))
    const { onChanged } = show({}, { latest_job: job('processing', 37) })
    await nextPoll()
    expect(fetchProcessingJob).toHaveBeenCalledTimes(1)
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('stops when it is done, and the name then opens the plan', async () => {
    fetchProcessingJob.mockResolvedValueOnce(job('completed', 100))
    const { onChanged } = show(); await start(); await wait(PROCESSING_POLL_INTERVAL_MS * 4)
    expect(fetchProcessingJob).toHaveBeenCalledTimes(1)
    expect(onChanged).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Not sent yet')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'house-plan.png' }).getAttribute('href')).toBe('#/app/projects/15/floors/9/floor-plans/42/interpretation/31')
  })

  it('shows only the safe reason when it failed', async () => {
    fetchProcessingJob.mockResolvedValueOnce(job('failed', 62, 'Analysis could not be completed.'))
    show(); await start(); await nextPoll()
    expect(screen.getByRole('alert').textContent).toBe('Analysis could not be completed.')
    expect(screen.getByText('Could not be read')).toBeTruthy()
  })

  it.each([['failed', 'The software could not read this plan. Try again.'], ['cancelled', 'Stopped']])('starts a new reading after one that %s', async (status, text) => {
    fetchProcessingJob.mockResolvedValueOnce(job(status, 62)).mockResolvedValueOnce(job('queued'))
    show(); await start(); await nextPoll()
    expect(screen.getByText(text)).toBeTruthy()
    startFloorPlanProcessing.mockResolvedValueOnce({ job_id: 47, status: 'queued' })
    await press('Try again'); await nextPoll()
    expect(startFloorPlanProcessing).toHaveBeenCalledTimes(2)
    expect(fetchProcessingJob).toHaveBeenLastCalledWith(47, expect.anything())
  })

  it.each([
    [403, 'You are not authorized to follow this plan.'],
    [404, 'This reading is no longer available.'],
    [422, 'The address of this reading is invalid.'],
  ])('stops safely after status %s', async (status, expected) => {
    fetchProcessingJob.mockRejectedValueOnce(error(status, 'raw private detail'))
    show(); await start(); await wait(PROCESSING_POLL_INTERVAL_MS * 3)
    expect(screen.getByRole('alert').textContent).toBe(expected)
    expect(screen.queryByText('raw private detail')).toBeNull()
    expect(button('Check again')).toBeNull()
    expect(fetchProcessingJob).toHaveBeenCalledTimes(1)
  })

  it('goes to sign-in and stops when the session ended', async () => {
    fetchProcessingJob.mockRejectedValueOnce(error(401))
    show(); await start(); await wait(PROCESSING_POLL_INTERVAL_MS * 3)
    expect(window.location.hash).toBe('#/signin?reason=session-expired')
    expect(fetchProcessingJob).toHaveBeenCalledTimes(1)
  })

  it.each([[503], [0]])('keeps the reading after a passing failure (%s) and checks again only when asked', async status => {
    fetchProcessingJob.mockRejectedValueOnce(error(status, 'raw network detail')).mockResolvedValueOnce(job('processing', 44)).mockResolvedValueOnce(job('processing', 58))
    show(); await start(); await wait(PROCESSING_POLL_INTERVAL_MS * 10)
    expect(fetchProcessingJob).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert').textContent).toBe('The progress is temporarily unavailable.')
    expect(screen.queryByText('raw network detail')).toBeNull()
    await press('Check again')
    expect(screen.getByText('44%')).toBeTruthy()
    await nextPoll()
    expect(screen.getByText('58%')).toBeTruthy()
    expect(startFloorPlanProcessing).toHaveBeenCalledTimes(1)
  })
})

describe('stopping a reading', () => {
  beforeEach(() => vi.useFakeTimers())

  it('stops a waiting one at once and no longer follows it', async () => {
    cancelProcessingJob.mockResolvedValueOnce({ job_id: 31, status: 'cancelled', cancellation_mode: 'queued_cancelled' })
    show(); await start(); await press('Stop')
    expect(cancelProcessingJob).toHaveBeenCalledWith(31, { signal: expect.any(AbortSignal) })
    expect(screen.getByText('Stopped')).toBeTruthy()
    await wait(PROCESSING_POLL_INTERVAL_MS * 2)
    expect(fetchProcessingJob).not.toHaveBeenCalled()
  })

  it('says that a running one stops as soon as it can', async () => {
    fetchProcessingJob.mockResolvedValueOnce(job('processing', 30))
    cancelProcessingJob.mockResolvedValueOnce({ job_id: 31, status: 'processing', cancellation_mode: 'cooperative_requested' })
    show(); await start(); await nextPoll(); await press('Stop')
    expect(screen.getByText('The software stops as soon as it safely can.')).toBeTruthy()
  })
})

describe('when the page loads its list again', () => {
  const again = (view, latest_job) => { view.rerender(<ul><PlanRow project={{ id: 15 }} canEdit onAct={view.onAct} onChanged={view.onChanged} plan={{ ...PLAN, latest_job }}/></ul>); return settle() }

  it('keeps a “Try again” that was pressed while the list was on its way, and the keyboard on its button', async () => {
    let answer, signal
    startFloorPlanProcessing.mockImplementation((_, options) => { signal = options.signal; return new Promise(resolve => { answer = resolve }) })
    const view = show({}, { latest_job: job('cancelled') }), pressed = button('Try again')
    pressed.focus(); await press('Try again')
    await again(view, job('cancelled'))
    expect(signal.aborted).toBe(false)
    expect(button('Starting…').getAttribute('aria-disabled')).toBe('true')
    await act(async () => answer({ job_id: 32, status: 'queued' }))
    expect(button('Stop')).toBe(pressed)
    expect(document.activeElement).toBe(pressed)
    await again(view, job('cancelled'))
    expect(screen.getByText('Waiting to be read')).toBeTruthy()
  })

  it('takes over a later reading and the end of this one', async () => {
    const view = show({}, { latest_job: job('processing', 30) })
    await again(view, job('failed', 30, 'The file has no pages.'))
    expect(screen.getByRole('alert').textContent).toBe('The file has no pages.')
    await again(view, { ...job('processing', 10), job_id: 32 })
    expect(screen.getByText('10%')).toBeTruthy()
    await again(view, { ...job('completed', 100), job_id: 32 })
    expect(screen.getByRole('link', { name: 'house-plan.png' })).toBeTruthy()
  })

  it('keeps saying why a start failed', async () => {
    startFloorPlanProcessing.mockRejectedValue(error(503))
    const view = show({}, { latest_job: job('cancelled') }); await press('Try again')
    await again(view, job('cancelled'))
    expect(screen.getByRole('alert').textContent).toBe('The software is temporarily unavailable. Try again.')
  })
})

describe('leaving the page', () => {
  it('aborts a start that is under way', async () => {
    let signal
    startFloorPlanProcessing.mockImplementation((_, options) => { signal = options.signal; return new Promise(() => {}) })
    const view = show(); await press('Find the devices'); view.unmount()
    expect(signal.aborted).toBe(true)
  })

  it('aborts a question that is under way, and clears the timer', async () => {
    vi.useFakeTimers()
    let signal
    fetchProcessingJob.mockImplementation((_, options) => { signal = options.signal; return new Promise(() => {}) })
    const view = show(); await start(); await nextPoll(); view.unmount()
    expect(signal.aborted).toBe(true)
    const other = show(); await start(); other.unmount()
    await wait(PROCESSING_POLL_INTERVAL_MS * 2)
    expect(fetchProcessingJob).toHaveBeenCalledTimes(1)
  })
})

describe('what the row offers', () => {
  const read = { latest_job: job('completed', 100) }

  it.each([
    [{ status: 'returned', revision_number: 2, decided_by_name: 'Ana' }, 'Returned by Ana'],
    [{ status: 'approved', revision_number: 2 }, 'Approved by VED'],
    [{ status: 'submitted', revision_number: 2 }, 'Sent for review'],
  ])('shows where the review stands: %o', (submission, label) => {
    show({}, { ...read, submission })
    expect(screen.getByText(label)).toBeTruthy()
    expect(screen.getByText('Version 2')).toBeTruthy()
  })

  it('reads a plan again only after asking', async () => {
    startFloorPlanProcessing.mockResolvedValueOnce({ job_id: 50, status: 'queued' })
    show({}, read)
    fireEvent.click(button('Re-analyze'))
    const dialog = within(await screen.findByRole('alertdialog', { name: 'Re-analyze this plan?' }))
    expect(dialog.getByText(/It normally keeps what you corrected or added/)).toBeTruthy()
    expect(startFloorPlanProcessing).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(dialog.getByRole('button', { name: 'Re-analyze' })) })
    expect(startFloorPlanProcessing).toHaveBeenCalledTimes(1)
  })

  it('links to the devices in the plan editor and to the original file', async () => {
    show({}, read); openMenu()
    expect((await screen.findByRole('menuitem', { name: 'List of devices' })).getAttribute('href')).toMatch(/^#\/app\/projects\/15\/floors\/\d+\/floor-plans\/42\/interpretation\/31\?measure=devices$/)
    expect(screen.getByRole('menuitem', { name: 'Download the original' }).getAttribute('href')).toMatch(/\/projects\/15\/floor-plans\/42\/original$/)
  })

  it('lets an Admin look, not change', async () => {
    show({ canEdit: false })
    expect(button('Find the devices')).toBeNull()
    cleanup(); show({ canEdit: false }, read)
    expect(button('Re-analyze')).toBeNull()
    cleanup(); show({ canEdit: false })
    openMenu()
    expect((await screen.findAllByRole('menuitem')).map(item => item.textContent)).toEqual(['What the plan shows', 'Download the original', 'File details'])
  })

  it('never reads a plan that was drawn from a blank sheet', async () => {
    show({}, { latest_job: { ...job('completed', 100), type: 'manual_drawing' } })
    expect(button('Re-analyze')).toBeNull()
    openMenu()
    const items = (await screen.findAllByRole('menuitem')).map(item => item.textContent)
    expect(items).toContain('Download the blank sheet')
    expect(items.join()).not.toMatch(/Find the devices|found devices/)
  })
})
