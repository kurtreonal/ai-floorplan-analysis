/* @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { workflowRequest } from '../../api/clientWorkflow.js'
import { ProjectWorkflowPanel } from './ProjectWorkflowPanel.jsx'

vi.mock('../../api/clientWorkflow.js', () => ({ workflowRequest: vi.fn() }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const SUMMARY = {
  stage: 'for_design', label: 'For design',
  history: [{ stage: 'for_design', label: 'For design', note: 'Admin created the project', created_at: '2026-12-16T10:00:00', actor_name: 'Admin' }],
  allowed_next: [{ stage: 'for_review', label: 'For review' }],
}

describe('project workflow panel', () => {
  it('shows the stage and its history, and lets Admin move to an allowed stage', async () => {
    workflowRequest.mockResolvedValueOnce(SUMMARY).mockResolvedValueOnce({ ...SUMMARY, stage: 'for_review', label: 'For review', allowed_next: [] })
    const onChanged = vi.fn()
    render(<ProjectWorkflowPanel projectId={7} canMove onChanged={onChanged} />)
    expect(await screen.findByText('Workflow stage: For design')).toBeTruthy()
    expect(screen.getByText('Admin created the project')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Move to'), { target: { value: 'for_review' } })
    fireEvent.click(screen.getByRole('button', { name: 'Move stage' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(workflowRequest).toHaveBeenLastCalledWith('/projects/7/workflow', { method: 'POST', body: { stage: 'for_review', note: null } })
    expect(await screen.findByText('Workflow stage: For review')).toBeTruthy()
  })

  it('gives Designers the history without a move control', async () => {
    workflowRequest.mockResolvedValueOnce({ ...SUMMARY, allowed_next: [] })
    render(<ProjectWorkflowPanel projectId={7} />)
    expect(await screen.findByText('Workflow stage: For design')).toBeTruthy()
    expect(screen.queryByLabelText('Move to')).toBeNull()
  })

  // T3.1 (panel item S19): required fields, then Validate or Return with a note.
  const INTAKE = {
    stage: 'submitted', label: 'Submitted', history: [],
    checklist: [{ key: 'name', label: 'Project name', complete: true }, { key: 'floor_plans', label: 'Floor-plan files', complete: false }],
    allowed_next: [{ stage: 'for_validation', label: 'Validated' }, { stage: 'returned_to_client', label: 'Returned to client' }],
  }

  it('blocks Validate while a required field is missing, and returns with a note', async () => {
    workflowRequest.mockResolvedValueOnce(INTAKE).mockResolvedValueOnce({ ...INTAKE, stage: 'returned_to_client', label: 'Returned to client', allowed_next: [{ stage: 'for_validation', label: 'Validated' }] })
    render(<ProjectWorkflowPanel projectId={7} canMove />)
    expect((await screen.findByText(/Floor-plan files/)).textContent).toContain('(missing)')
    expect(screen.getByRole('button', { name: 'Validate request' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Return to Client' }).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Note for the Client'), { target: { value: ' Send the ground floor. ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Return to Client' }))
    await waitFor(() => expect(workflowRequest).toHaveBeenLastCalledWith('/projects/7/workflow', { method: 'POST', body: { stage: 'returned_to_client', note: 'Send the ground floor.' } }))
    expect(await screen.findByText('Workflow stage: Returned to client')).toBeTruthy()
  })

  it('validates once every required field is complete', async () => {
    const complete = { ...INTAKE, checklist: INTAKE.checklist.map(item => ({ ...item, complete: true })) }
    workflowRequest.mockResolvedValueOnce(complete).mockResolvedValueOnce({ ...complete, stage: 'for_validation', label: 'Validated', allowed_next: [] })
    render(<ProjectWorkflowPanel projectId={7} canMove />)
    fireEvent.click(await screen.findByRole('button', { name: 'Validate request' }))
    await waitFor(() => expect(workflowRequest).toHaveBeenLastCalledWith('/projects/7/workflow', { method: 'POST', body: { stage: 'for_validation', note: null } }))
    expect(await screen.findByText('Workflow stage: Validated')).toBeTruthy()
  })

  it('shows Designers the checklist without decision controls', async () => {
    workflowRequest.mockResolvedValueOnce({ ...INTAKE, allowed_next: [] })
    render(<ProjectWorkflowPanel projectId={7} />)
    expect(await screen.findByText('Required fields')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Validate request' })).toBeNull()
    expect(screen.queryByLabelText('Note for the Client')).toBeNull()
  })
})
