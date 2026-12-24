import { getAdminHref } from '../routes/projectRoutes.js'

const inProject = route => route.projectId || route.section
const adminIn = (...sections) => route => route.view === 'administration' && sections.includes(route.adminSection)

const HOME = { icon: 'home', href: '#/app', active: route => route.view === 'dashboard' && !route.section }
const PROJECTS = { label: 'Projects', icon: 'folder', href: '#/app/projects', active: route => Boolean(inProject(route)) }
const MESSAGES = { label: 'Messages', icon: 'message', href: '#/app/messages', count: 'messages', active: route => route.view === 'messages' }

const MENUS = {
  ADMIN: [
    { ...HOME, label: 'Home' }, PROJECTS,
    { label: 'Reviews', icon: 'review', href: getAdminHref('reviews'), count: 'reviews', active: adminIn('reviews') },
    MESSAGES,
    { label: 'Prices and materials', icon: 'tag', href: getAdminHref('prices'), active: adminIn('prices', 'assemblies', 'pairs', 'legends') },
    { label: 'People', icon: 'people', href: getAdminHref('users'), count: 'people', active: adminIn('users') },
    { label: 'Settings', icon: 'settings', href: '#/app/settings?section=defaults', active: route => route.view === 'settings' || adminIn('labelling', 'activity')(route) },
  ],
  DESIGNER: [
    { ...HOME, label: 'My work' }, PROJECTS, MESSAGES,
    { label: 'Symbol labelling', icon: 'edit', href: getAdminHref('labelling'), active: adminIn('labelling') },
  ],
  CLIENT: [{ ...HOME, label: 'My projects', active: route => !['messages', 'account'].includes(route.view) }, MESSAGES],
}

export const ROLE_NAMES = { ADMIN: 'VED admin', DESIGNER: 'Designer', CLIENT: 'Client' }

export function workspaceMenu(role) {
  return MENUS[role] || MENUS.CLIENT
}
