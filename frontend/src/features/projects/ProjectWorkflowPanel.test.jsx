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
})
