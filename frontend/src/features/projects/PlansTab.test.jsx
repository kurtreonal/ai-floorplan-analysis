/* @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { floorPlanLifecycle } from '../../api/floorPlanLifecycle.js'
import { FloorPlanApiError, listFloorPlans, uploadFloorPlan } from '../../api/floorPlans.js'
import { fetchProcessingJob, listProcessingJobs, ProcessingJobApiError, startFloorPlanProcessing } from '../../api/processingJobs.js'
import { createProjectFloor, listProjectFloors, ProjectFloorApiError } from '../../api/projectFloors.js'
import { FLOOR_PLAN_ACCEPT } from './floorPlanFile.js'
import { FloorPlanUploadForm } from './FloorPlanUploadForm.jsx'
import { PlansTab } from './PlansTab.jsx'
import { useProjectPlans } from './useProjectPlans.js'

vi.mock('../../api/projectFloors.js', async () => ({ ...await vi.importActual('../../api/projectFloors.js'), createProjectFloor: vi.fn(), listProjectFloors: vi.fn() }))
vi.mock('../../api/floorPlans.js', async () => ({ ...await vi.importActual('../../api/floorPlans.js'), listFloorPlans: vi.fn(), uploadFloorPlan: vi.fn() }))
vi.mock('../../api/processingJobs.js', async () => ({ ...await vi.importActual('../../api/processingJobs.js'), fetchProcessingJob: vi.fn(), listProcessingJobs: vi.fn(), startFloorPlanProcessing: vi.fn() }))
vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
vi.mock('../../api/floorPlanLifecycle.js', () => ({ floorPlanLifecycle: vi.fn() }))

const PROJECT = { id: 7, blueprint_availability: 'available_now', intake_status: 'assigned' }
const FLOORS = [{ id: 12, project_id: 7, name: 'Ground Floor', sort_order: 0 }, { id: 19, project_id: 7, name: 'Second Floor', sort_order: 1 }]
const PLAN = { id: 42, project_floor_id: 12, original_filename: 'house-plan.png', mime_type: 'image/png', file_size: 4, processing_status: 'uploaded' }
const DONE = { job_id: 31, type: 'floor_plan_analysis', status: 'completed', progress: 100, error_message: null, created_at: '2026-01-02T03:04:05', updated_at: '2026-01-02T03:05:05' }
const SAFE_LIST_ERROR = 'The floor plans are temporarily unavailable.'

const button = name => screen.queryByRole('button', { name })
const file = (name = 'house-plan.png', type = 'image/png') => new File([new Uint8Array([1, 2, 3, 4])], name, { type })
const choose = chosen => fireEvent.change(screen.getByLabelText(/^File/), { target: { files: [chosen] } })
const bytes = source => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(reader.error); reader.onload = () => resolve([...new Uint8Array(reader.result)]); reader.readAsArrayBuffer(source) })
function pending(mock) { let answer; mock.mockReturnValueOnce(new Promise(resolve => { answer = resolve })); return value => act(async () => answer(value)) }

// The tab with its own data, as the project page gives it.
function Tab({ role, project, ...props }) { return <PlansTab project={project} planData={useProjectPlans(project.id)} role={role} onOpened={() => {}} {...props}/> }
function show({ role = 'DESIGNER', project, ...props } = {}) {
  const onChanged = vi.fn()
  return { ...render(<Tab role={role} project={{ ...PROJECT, ...project }} onChanged={onChanged} {...props}/>), onChanged }
}
async function openUpload() { fireEvent.click(await screen.findByRole('button', { name: 'Upload a plan' })) }
async function upload(chosen = file()) {
  choose(chosen); fireEvent.click(screen.getByLabelText('Lighting layout'))
  fireEvent.click(button('Upload this plan')); await act(async () => {})
}

beforeEach(() => {
  listProjectFloors.mockResolvedValue(FLOORS); listFloorPlans.mockResolvedValue([]); listProcessingJobs.mockResolvedValue([])
  startFloorPlanProcessing.mockResolvedValue({ job_id: 81, status: 'queued' }); workflowRequest.mockResolvedValue({ status: null })
})
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); window.location.hash = '' })

describe('the floors and their plans', () => {
  it('says that it is loading, then groups the plans by floor in the order of the building', async () => {
    const answer = pending(listProjectFloors)
    listFloorPlans.mockResolvedValue([{ ...PLAN, id: 43, project_floor_id: 19, original_filename: 'second.pdf' }, PLAN])
    show()
    expect(screen.getByRole('status').textContent).toContain('Loading the floor plans')
    await answer([FLOORS[1], FLOORS[0]])
    const floors = screen.getAllByRole('region').map(region => region.textContent)
    expect(floors[0]).toMatch(/^Ground Floor.*house-plan\.png/)
    expect(floors[1]).toMatch(/^Second Floor.*second\.pdf/)
  })

  it('says when a floor has no plan and when a project has no floor', async () => {
    show()
    expect(await screen.findAllByText('No plan on this floor yet.')).toHaveLength(2)
    cleanup(); listProjectFloors.mockResolvedValue([]); show()
    expect(await screen.findByText('No floors yet')).toBeTruthy()
    // A plan needs a floor first.
    expect(button('Add a floor')).toBeTruthy()
    expect(button('Upload a plan')).toBeNull()
  })

  it('opens a plan that was read, and shows what VED answered', async () => {
    listFloorPlans.mockResolvedValue([PLAN]); listProcessingJobs.mockResolvedValue([DONE])
    workflowRequest.mockResolvedValue({ status: 'returned', revision_number: 3, decided_by_name: 'Ana' })
    show()
    expect((await screen.findByRole('link', { name: PLAN.original_filename })).getAttribute('href')).toBe('#/app/projects/7/floors/12/floor-plans/42/interpretation/31')
    expect(screen.getByText('Returned by Ana')).toBeTruthy()
  })

  it('still lists the plan when VED’s answer can’t be read', async () => {
    listFloorPlans.mockResolvedValue([PLAN]); listProcessingJobs.mockResolvedValue([DONE]); workflowRequest.mockRejectedValue(new Error('private'))
    show()
    expect(await screen.findByText('Not sent yet')).toBeTruthy()
  })

  it('lets an Admin look, not change', async () => {
    listFloorPlans.mockResolvedValue([PLAN])
    show({ role: 'ADMIN', initialTool: 'upload' })
    expect(await screen.findByText('Not read yet')).toBeTruthy()
    for (const name of ['Find the devices', 'Upload a plan', 'Add a floor', 'Start a blank plan', 'Rename Ground Floor', 'Upload this plan']) expect(button(name)).toBeNull()
  })

  it('follows a reading that is still running', async () => {
    vi.useFakeTimers()
    listFloorPlans.mockResolvedValue([PLAN]); listProcessingJobs.mockResolvedValue([{ ...DONE, status: 'processing', progress: 37 }])
    fetchProcessingJob.mockResolvedValue(DONE)
    show(); await act(async () => {})
    expect(screen.getByText('Finding devices')).toBeTruthy()
    listProcessingJobs.mockResolvedValue([DONE])
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(fetchProcessingJob).toHaveBeenCalledWith(31, { signal: expect.any(AbortSignal) })
    expect(screen.getByRole('link', { name: PLAN.original_filename })).toBeTruthy()
  })

  it('renames a floor, and refuses to overwrite a name it did not see', async () => {
    const { onChanged } = show()
    fireEvent.click(await screen.findByRole('button', { name: 'Rename Ground Floor' }))
    fireEvent.change(await screen.findByLabelText('Floor name'), { target: { value: ' Lobby ' } })
    fireEvent.click(button('Save the name'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(workflowRequest).toHaveBeenCalledWith('/projects/7/floors/12', { method: 'PATCH', body: { name: 'Lobby', expected_name: 'Ground Floor' } })
  })

  it.each([[null, 'Ground Floor – Power layout'], ['Outlets', 'Outlets']])('renames a plan with the stored name %s, not the name it shows', async (stored, shown) => {
    listFloorPlans.mockResolvedValue([{ ...PLAN, display_name: stored, name: shown }])
    const { onChanged } = show(), open = async () => {
      fireEvent.keyDown(await screen.findByRole('button', { name: `More for ${shown}` }), { key: 'Enter' })
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
      return screen.findByLabelText('Plan name')
    }
    expect((await open()).value).toBe(shown)
    fireEvent.click(button('Save the name'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(workflowRequest).not.toHaveBeenCalledWith('/projects/7/floor-plans/42/name', expect.anything())
    fireEvent.change(await open(), { target: { value: 'Clinic outlets' } })
    fireEvent.click(button('Save the name'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(workflowRequest).toHaveBeenCalledWith('/projects/7/floor-plans/42/name', { method: 'PATCH', body: { name: 'Clinic outlets', expected_name: stored } })
  })
})

describe('when the plans can’t be read', () => {
  it.each([[listProjectFloors, ProjectFloorApiError], [listFloorPlans, FloorPlanApiError]])('shows a safe message and tries again', async (list, Problem) => {
    list.mockRejectedValueOnce(new Problem('private trace', 503))
    show()
    expect((await screen.findByRole('alert')).textContent).toBe(SAFE_LIST_ERROR)
    expect(screen.queryByText('private trace')).toBeNull()
    fireEvent.click(button('Try again'))
    expect(await screen.findByRole('heading', { name: 'Ground Floor' })).toBeTruthy()
    expect(list).toHaveBeenCalledTimes(2)
  })

  it.each([[403, 'You are not authorized to view these floor plans.'], [404, 'This project or one of its plans is no longer available.']])('handles status %s safely', async (status, message) => {
    listFloorPlans.mockRejectedValue(new FloorPlanApiError('private', status))
    show()
    expect((await screen.findByRole('alert')).textContent).toBe(message)
    expect(screen.queryByText('private')).toBeNull()
  })

  it('goes to sign-in when the session ended', async () => {
    listFloorPlans.mockResolvedValue([PLAN]); listProcessingJobs.mockRejectedValue(new ProcessingJobApiError('private', 401, 'AUTHENTICATION_REQUIRED'))
    show()
    await waitFor(() => expect(window.location.hash).toBe('#/signin?reason=session-expired'))
  })

  it('stops asking when the page is left', async () => {
    listFloorPlans.mockReturnValue(new Promise(() => {}))
    const view = show(), { signal } = listFloorPlans.mock.calls[0][1]
    view.unmount()
    expect(signal.aborted).toBe(true)
  })

  it('drops an older answer that comes in late', async () => {
    const older = pending(listFloorPlans)
    const other = { ...PLAN, id: 99, original_filename: 'newest.png' }
    listFloorPlans.mockResolvedValue([other])
    const { rerender } = render(<Tab role="DESIGNER" project={PROJECT} onChanged={() => {}}/>)
    rerender(<Tab role="DESIGNER" project={{ ...PROJECT, id: 8 }} onChanged={() => {}}/>)
    expect(await screen.findByText('newest.png')).toBeTruthy()
    await older([PLAN])
    expect(screen.queryByText(PLAN.original_filename)).toBeNull()
  })
})

describe('adding a floor', () => {
  const openFloor = async () => fireEvent.click(await screen.findByRole('button', { name: 'Add a floor' }))

  it('adds the first floor by name', async () => {
    listProjectFloors.mockResolvedValue([]); createProjectFloor.mockResolvedValue(FLOORS[0])
    show(); await openFloor()
    fireEvent.change(screen.getByLabelText(/^Floor name/), { target: { value: '  Ground Floor  ' } })
    fireEvent.click(button('Add'))
    expect(await screen.findByRole('heading', { name: 'Ground Floor' })).toBeTruthy()
    expect(createProjectFloor).toHaveBeenCalledWith(7, { name: 'Ground Floor' }, { signal: expect.any(AbortSignal) })
    expect(button('Upload a plan')).toBeTruthy()
  })

  it('numbers several floors, and says which are left when one fails', async () => {
    createProjectFloor.mockResolvedValueOnce({ id: 20, name: 'Floor 3', sort_order: 2 }).mockRejectedValueOnce(new ProjectFloorApiError('private', 503)).mockResolvedValueOnce({ id: 21, name: 'Floor 4', sort_order: 3 })
    show(); await openFloor()
    fireEvent.change(screen.getByLabelText('How many floors'), { target: { value: '2' } })
    fireEvent.click(button('Add'))
    expect((await screen.findByRole('alert')).textContent).toBe('1 added. Try the other 1 again. Floors can’t be added right now. Try again in a moment.')
    fireEvent.click(button('Add'))
    await waitFor(() => expect(createProjectFloor.mock.calls.map(([, body]) => body.name)).toEqual(['Floor 3', 'Floor 4', 'Floor 4']))
    expect(await screen.findByRole('heading', { name: 'Floor 4' })).toBeTruthy()
  })

  it('locks the form while it is adding', async () => {
    const answer = pending(createProjectFloor)
    show(); await openFloor()
    const form = button('Add').closest('form')
    fireEvent.submit(form); fireEvent.submit(form)
    expect(button('Adding…').disabled).toBe(true)
    expect(createProjectFloor).toHaveBeenCalledTimes(1)
    await answer({ id: 20, name: 'Floor 3', sort_order: 2 })
  })
})

describe('uploading a plan', () => {
  it('opens the form that the next step card asks for, once', async () => {
    const onOpened = vi.fn()
    show({ initialTool: 'upload', onOpened })
    expect(await screen.findByRole('heading', { name: 'Upload a plan' })).toBeTruthy()
    expect(onOpened).toHaveBeenCalled()
  })

  it('uploads to the chosen floor, starts to read it, and shows the plan once', async () => {
    uploadFloorPlan.mockResolvedValue({ ...PLAN, project_floor_id: 19 })
    const { onChanged } = show(); await openUpload()
    fireEvent.change(screen.getByLabelText('Floor'), { target: { value: '19' } })
    listFloorPlans.mockResolvedValue([{ ...PLAN, project_floor_id: 19 }]); listProcessingJobs.mockResolvedValue([{ ...DONE, job_id: 81, status: 'queued', progress: 0 }])
    await upload()
    expect(uploadFloorPlan).toHaveBeenCalledWith(7, { projectFloorId: '19', file: expect.any(File), layoutType: ['lighting'] }, { signal: expect.any(AbortSignal) })
    expect(startFloorPlanProcessing).toHaveBeenCalledWith(42, { signal: expect.any(AbortSignal) })
    const second = screen.getByRole('region', { name: 'Second Floor' })
    expect(await within(second).findByText('Waiting to be read')).toBeTruthy()
    expect(screen.getAllByText(PLAN.original_filename)).toHaveLength(1)
    expect(button('Upload this plan')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(button('Upload a plan')))
    expect(onChanged).toHaveBeenCalled()
  })

  it('shows the uploaded plan at once, before the list is loaded again', async () => {
    uploadFloorPlan.mockResolvedValue(PLAN)
    show(); await openUpload()
    listFloorPlans.mockReturnValue(new Promise(() => {}))
    await upload()
    expect(screen.getByText(PLAN.original_filename)).toBeTruthy()
  })

  it('keeps an uploaded plan when the reading can’t start, and never uploads it twice', async () => {
    uploadFloorPlan.mockResolvedValue(PLAN); startFloorPlanProcessing.mockRejectedValue(new ProcessingJobApiError('Unavailable', 503))
    show(); await openUpload(); listFloorPlans.mockResolvedValue([PLAN])
    await upload()
    expect(await screen.findByText(/The plan is saved, but the software could not start to read it/)).toBeTruthy()
    expect(button('Find the devices')).toBeTruthy()
    expect(uploadFloorPlan).toHaveBeenCalledTimes(1)
  })

  it('accepts PDF, JPG and PNG only', async () => {
    show(); await openUpload()
    expect(screen.getByLabelText(/^File/).getAttribute('accept')).toBe(FLOOR_PLAN_ACCEPT)
    for (const kind of ['.jpg', '.jpeg', '.png', '.pdf']) expect(FLOOR_PLAN_ACCEPT).toContain(kind)
    choose(file('plan.gif', 'image/gif'))
    expect(screen.getByRole('alert').textContent).toBe('Choose a PDF, JPG or PNG file.')
    for (const type of ['', 'image/jpeg']) { choose(file('plan.png', type)); expect(screen.getByRole('alert').textContent).toMatch(/not what its name says/) }
    fireEvent.click(button('Upload this plan'))
    expect(uploadFloorPlan).not.toHaveBeenCalled()
  })

  it('needs to know what the plan shows', async () => {
    show(); await openUpload(); choose(file())
    fireEvent.click(button('Upload this plan'))
    expect(screen.getByRole('alert').textContent).toBe('Choose what the plan shows.')
    expect(uploadFloorPlan).not.toHaveBeenCalled()
  })

  it('locks the whole form while it uploads', async () => {
    const answer = pending(uploadFloorPlan)
    show(); await openUpload(); await upload()
    fireEvent.submit(button('Uploading…').closest('form'))
    expect(uploadFloorPlan).toHaveBeenCalledTimes(1)
    for (const control of [button('Uploading…'), screen.getByLabelText('Floor'), screen.getByLabelText(/^File/), button('Cancel')]) expect(control.disabled).toBe(true)
    await answer(PLAN)
  })

  it('keeps the chosen file unchanged after a failed upload', async () => {
    const chosen = file(), before = await bytes(chosen)
    uploadFloorPlan.mockRejectedValue(new FloorPlanApiError('The uploaded image is corrupt.', 422, 'UPLOAD_IMAGE_INVALID'))
    show(); await openUpload(); await upload(chosen)
    expect(screen.getByRole('alert').textContent).toBe('The uploaded image is corrupt.')
    expect([chosen.name, chosen.size, chosen.type]).toEqual(['house-plan.png', 4, 'image/png'])
    expect(await bytes(chosen)).toEqual(before)
    fireEvent.click(button('Upload this plan'))
    await waitFor(() => expect(uploadFloorPlan).toHaveBeenCalledTimes(2))
    expect(uploadFloorPlan.mock.calls[1][1].file).toBe(chosen)
  })

  it.each([
    [413, 'backend detail', 'The file is too large.'],
    [415, 'This MIME type is unsupported.', 'This MIME type is unsupported.'],
    [403, 'backend detail', 'You are not authorized to upload floor plans.'],
    [404, 'backend detail', 'This project or floor is no longer available.'],
    [503, 'backend detail', 'Plans can’t be uploaded right now. Try again in a moment.'],
    [500, 'backend detail', 'The plan could not be uploaded. Try again.'],
  ])('shows a safe message for status %s', async (status, detail, expected) => {
    uploadFloorPlan.mockRejectedValue(new FloorPlanApiError(detail, status, 'CODE'))
    render(<FloorPlanUploadForm projectId={7} floors={FLOORS} floorId={12} onFloorChange={() => {}} onUploaded={() => {}} onClose={() => {}}/>)
    await upload()
    expect(screen.getByRole('alert').textContent).toBe(expected)
  })

  it('goes to sign-in when the session ended', async () => {
    uploadFloorPlan.mockRejectedValue(new FloorPlanApiError('Authentication is required.', 401, 'AUTHENTICATION_REQUIRED'))
    show(); await openUpload(); await upload()
    expect(window.location.hash).toBe('#/signin?reason=session-expired')
  })

  it('gives the keyboard back to the button after closing', async () => {
    show(); await openUpload()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Floor')))
    fireEvent.click(button('Cancel'))
    expect(document.activeElement).toBe(button('Upload a plan'))
  })

  it('offers a blank plan only when the client has none', async () => {
    show(); await screen.findByRole('button', { name: 'Upload a plan' })
    expect(button('Start a blank plan')).toBeNull()
    cleanup(); show({ project: { blueprint_availability: 'unavailable' } })
    expect(await screen.findByRole('button', { name: 'Start a blank plan' })).toBeTruthy()
  })
})

describe('the trash', () => {
  const SAVED = { id: 42, project_floor_id: 12, original_filename: PLAN.original_filename, revision: 0, removed: false, active_jobs: 2, saved_layouts: 3, saved_reviews: 1 }
  async function askToTrash() {
    listFloorPlans.mockResolvedValue([PLAN])
    const view = show()
    fireEvent.keyDown(await screen.findByRole('button', { name: `More for ${PLAN.original_filename}` }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Move to the trash' }))
    await screen.findByText(/It leaves this project’s plans/)
    return view
  }

  it('says what happens to the saved work, then moves the plan only after a yes', async () => {
    floorPlanLifecycle.mockResolvedValueOnce(SAVED).mockResolvedValueOnce({ ...SAVED, removed: true, revision: 1 })
    const { onChanged } = await askToTrash()
    expect(screen.getByText(/VED keeps the original file, 3 saved drawings and 1 review\. The software stops reading it\./)).toBeTruthy()
    expect(floorPlanLifecycle).toHaveBeenCalledTimes(1)
    listFloorPlans.mockResolvedValue([])
    fireEvent.click(button('Move to the trash'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(floorPlanLifecycle.mock.calls[1]).toEqual([7, 'floor-plans/42', { method: 'DELETE', body: { expected_revision: 0, request_id: expect.any(String) } }])
    expect(screen.queryByText(PLAN.original_filename)).toBeNull()
  })

  it('changes nothing after a no, and gives the keyboard back', async () => {
    floorPlanLifecycle.mockResolvedValue(SAVED)
    await askToTrash()
    fireEvent.click(button('Cancel'))
    expect(floorPlanLifecycle).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(document.activeElement).toBe(button(`More for ${PLAN.original_filename}`)))
  })

  it('sends an interrupted request again as the very same one', async () => {
    floorPlanLifecycle.mockResolvedValueOnce(SAVED).mockRejectedValueOnce(new FloorPlanApiError('Interrupted.', 503)).mockResolvedValueOnce({ ...SAVED, removed: true, revision: 1 })
    const { onChanged } = await askToTrash()
    fireEvent.click(button('Move to the trash'))
    expect(await screen.findByText('Interrupted.')).toBeTruthy()
    fireEvent.click(button('Try the same again'))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(floorPlanLifecycle.mock.calls[2]).toEqual(floorPlanLifecycle.mock.calls[1])
  })

  function openTrash() { const details = screen.getByText('Trash').closest('details'); details.open = true; fireEvent(details, new Event('toggle')) }

  it('is read only when it is opened, and an Admin can’t restore from it', async () => {
    floorPlanLifecycle.mockResolvedValue([{ ...SAVED, removed: true, revision: 1 }])
    show({ role: 'ADMIN' }); await screen.findByText('Trash')
    expect(floorPlanLifecycle).not.toHaveBeenCalled()
    openTrash()
    expect(await screen.findByText(PLAN.original_filename)).toBeTruthy()
    expect(button('Put it back')).toBeNull()
  })

  it('puts a plan back after a yes, and says that the reading does not go on by itself', async () => {
    const gone = { ...SAVED, removed: true, revision: 1 }
    floorPlanLifecycle.mockResolvedValueOnce([gone]).mockResolvedValueOnce(gone).mockResolvedValueOnce(SAVED).mockResolvedValueOnce([])
    const { onChanged } = show(); await screen.findByText('Trash'); openTrash()
    fireEvent.click(await screen.findByRole('button', { name: 'Put it back' }))
    expect(await screen.findByText(/start that again/)).toBeTruthy()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Put it back' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(floorPlanLifecycle.mock.calls[2]).toMatchObject([7, 'floor-plans/42/restore', { method: 'POST', body: { expected_revision: 1 } }])
    expect(await screen.findByText('The trash is empty.')).toBeTruthy()
  })
})
