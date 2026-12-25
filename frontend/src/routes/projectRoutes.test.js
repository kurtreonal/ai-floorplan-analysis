import { describe, expect, it } from 'vitest'

import { getProtectedRouteRedirect } from './authRoutes.js'
import {
  getDemoInterpretationHref, getDetectionReviewHref, getLayoutHref, getProjectHref,
  getMessagesHref, getPeopleHref, getReviewHref, getReviewsHref, getViewer3dHref, getEstimateHref, parseProjectRoute,
} from './projectRoutes.js'


describe('project hash routes', () => {
  it('parses the dashboard and positive project IDs', () => {
    expect(parseProjectRoute('/app')).toEqual({ view: 'dashboard', projectId: null })
    expect(parseProjectRoute('/app/projects')).toEqual({ view: 'dashboard', projectId: null, section: 'projects' })
    expect(parseProjectRoute('/app/clients')).toEqual({ view: 'dashboard', projectId: null, section: 'projects' })
    expect(parseProjectRoute('/app/projects/new')).toEqual({ view: 'new-project', projectId: null, section: 'projects' })
    expect(parseProjectRoute('/app/settings?section=process-terms').settingsSection).toBe('process-terms')
    expect(parseProjectRoute('/app/projects/42')).toEqual({ view: 'project', projectId: 42, tab: 'overview' })
    expect(getProjectHref(42)).toBe('#/app/projects/42')
  })

  it('keeps the open tab of a project in the address', () => {
    for (const tab of ['plans', 'costs', 'messages', 'visits', 'history']) {
      expect(getProjectHref(42, tab)).toBe(`#/app/projects/42/${tab}`)
      expect(parseProjectRoute(`/app/projects/42/${tab}`)).toEqual({ view: 'project', projectId: 42, tab })
    }
    for (const tab of ['overview', 'other', '../admin', undefined]) expect(getProjectHref(42, tab)).toBe('#/app/projects/42')
    for (const route of ['/app/projects/42/other', '/app/projects/0/plans', '/app/projects/x/plans', '/app/projects/42/plans/7']) expect(parseProjectRoute(route)).toEqual({ view: 'invalid', projectId: null })
  })

  it('keeps old settings links and the way back from Google working', () => {
    for (const route of ['/app/account', '/app/settings', '/app/settings?section=account', '/app/settings?section=preferences', '/app/settings?section=other']) expect(parseProjectRoute(route)).toEqual({ view: 'account', projectId: null })
    expect(parseProjectRoute('/app/settings?section=users')).toEqual({ view: 'administration', projectId: null, adminSection: 'users' })
    for (const section of ['rates', 'defaults', 'process-terms', 'workspace-data']) expect(parseProjectRoute(`/app/settings?section=${section}`)).toEqual({ view: 'settings', projectId: null, settingsSection: section })
    expect(parseProjectRoute('/app/admin')).toEqual({ view: 'administration', projectId: null, adminSection: 'users' })
  })

  it('keeps the open part of People in the address', () => {
    const people = { view: 'administration', projectId: null, adminSection: 'users' }
    for (const tab of ['clients', 'designers', 'new']) expect(parseProjectRoute(getPeopleHref(tab).slice(1))).toEqual({ ...people, people: tab })
    expect(getPeopleHref()).toBe('#/app/admin/users')
    expect(parseProjectRoute('/app/admin/users?show=other')).toEqual(people)
  })

  it('keeps the open part of Reviews, and one plan, in the address', () => {
    const reviews = { view: 'administration', projectId: null, adminSection: 'reviews' }
    expect(parseProjectRoute(getReviewsHref().slice(1))).toEqual(reviews)
    expect(parseProjectRoute(getReviewsHref('approved').slice(1))).toEqual({ ...reviews, reviews: 'approved' })
    expect(parseProjectRoute(getReviewHref(31).slice(1))).toEqual({ ...reviews, review: 31 })
    for (const query of ['show=waiting', 'show=other', 'plan=0', 'plan=-1', 'plan=3x', 'plan=']) expect(parseProjectRoute(`/app/admin/reviews?${query}`)).toEqual(reviews)
  })

  it('keeps the open conversation in the address', () => {
    const none = { view: 'messages', projectId: null, conversation: null, compose: false }
    expect(parseProjectRoute('/app/messages')).toEqual(none)
    expect(parseProjectRoute('/app/messages?new')).toEqual({ ...none, compose: true })
    for (const conversation of [{ kind: 'project', id: 7 }, { kind: 'contact', id: 12 }]) expect(parseProjectRoute(getMessagesHref(conversation).slice(1))).toEqual({ ...none, conversation })
    for (const open of ['project-0', 'project-', 'admin-3', 'project-7x', 'contact--1']) expect(parseProjectRoute(`/app/messages?open=${open}`)).toEqual(none)
    expect(getMessagesHref()).toBe('#/app/messages')
  })

  it('parses and builds an exact detection review route', () => {
    expect(parseProjectRoute('/app/projects/15/floor-plans/81/detections/103')).toEqual({
      view: 'detection-review', projectId: 15, floorPlanId: 81, processingJobId: 103,
    })
    expect(getDetectionReviewHref(15, 81, 103)).toBe(
      '#/app/projects/15/floor-plans/81/detections/103',
    )
  })

  it('parses the project-bound estimate workspace and rejects unsafe addresses', () => {
    expect(parseProjectRoute('/app/projects/15/estimates')).toEqual({ view: 'estimates', projectId: 15 })
    expect(getEstimateHref(15)).toBe('#/app/projects/15/estimates')
    for (const route of ['/app/projects/0/estimates', '/app/projects/15/estimates/extra', '/app/projects/999999999999999999/estimates']) expect(parseProjectRoute(route)).toEqual({ view: 'invalid', projectId: null })
    expect(() => getEstimateHref(-1)).toThrow()
  })

  it('parses and builds an exact unified interpretation route', () => {
    expect(parseProjectRoute('/app/projects/15/floors/9/floor-plans/81/interpretation/103')).toEqual({
      view: 'demo-interpretation', projectId: 15, projectFloorId: 9,
      floorPlanId: 81, processingJobId: 103,
    })
    expect(getDemoInterpretationHref(15, 9, 81, 103)).toBe(
      '#/app/projects/15/floors/9/floor-plans/81/interpretation/103',
    )
  })

  it('parses and builds the exact current layout route', () => {
    expect(parseProjectRoute('/app/projects/15/floors/2/layout')).toEqual({
      view: 'layout', projectId: 15, projectFloorId: 2,
    })
    expect(getLayoutHref(15, 2)).toBe('#/app/projects/15/floors/2/layout')
    for (const route of [
      '/app/projects/15/floors/0/layout', '/app/projects/15/floors/-2/layout',
      '/app/projects/15/floors/2.1/layout', '/app/projects/15/floors/%32/layout',
      '/app/projects/15/floors/2/layout/extra',
      '/app/projects/999999999999999999/floors/2/layout',
    ]) expect(parseProjectRoute(route)).toEqual({ view: 'invalid', projectId: null })
    for (const ids of [[0, 2], [15, -2], [15, 2.1], [15, Number.MAX_SAFE_INTEGER + 1]]) {
      expect(() => getLayoutHref(...ids)).toThrow()
    }
  })

  it('parses and builds the exact 3D viewer route', () => {
    expect(parseProjectRoute('/app/projects/15/floors/2/viewer-3d')).toEqual({
      view: 'viewer-3d', projectId: 15, projectFloorId: 2,
    })
    expect(getViewer3dHref(15, 2)).toBe('#/app/projects/15/floors/2/viewer-3d')
    for (const route of [
      '/app/projects/15/floors/0/viewer-3d', '/app/projects/15/floors/-2/viewer-3d',
      '/app/projects/15/floors/2.1/viewer-3d', '/app/projects/15/floors/%32/viewer-3d',
      '/app/projects/15/floors/2/viewer-3d/extra',
      '/app/projects/999999999999999999/floors/2/viewer-3d',
    ]) expect(parseProjectRoute(route)).toEqual({ view: 'invalid', projectId: null })
    for (const ids of [[0, 2], [15, -2], [15, 2.1], [15, Number.MAX_SAFE_INTEGER + 1]]) {
      expect(() => getViewer3dHref(...ids)).toThrow()
    }
  })

  it('rejects malformed detection review segments', () => {
    for (const route of [
      '/app/projects/1/floor-plans/2/detections',
      '/app/projects/1/floor-plans/2/detections/0',
      '/app/projects/1/floor-plans/-2/detections/3',
      '/app/projects/1/floor-plans/2/detections/3/extra',
      '/app/projects/1/floor-plans/2/detections/3.1',
      '/app/projects/1/floor-plans/2/detections/%33',
      '/app/projects/999999999999999999/floor-plans/2/detections/3',
    ]) expect(parseProjectRoute(route)).toEqual({ view: 'invalid', projectId: null })
  })

  it('rejects missing, invalid, and unsafe project IDs', () => {
    expect(parseProjectRoute('/app/projects/0')).toEqual({ view: 'invalid', projectId: null })
    expect(parseProjectRoute('/app/projects/nope')).toEqual({ view: 'invalid', projectId: null })
    expect(parseProjectRoute('/app/projects/999999999999999999999')).toEqual({ view: 'invalid', projectId: null })
  })

  it('keeps unauthenticated application routes redirected to sign-in', () => {
    expect(getProtectedRouteRedirect('unauthenticated')).toBe(
      '#/signin?reason=authentication-required',
    )
    expect(getProtectedRouteRedirect('unauthenticated', true)).toBe('#/signin')
    expect(getProtectedRouteRedirect('authenticated')).toBeNull()
  })
})
