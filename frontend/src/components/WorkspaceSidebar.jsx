import { useState } from 'react'
import vedLogo from '../assets/ved-logo.png'
import vedLogoDark from '../assets/ved-logo-dark.png'
import { useUserPreferences } from '../features/settings/useUserPreferences.js'
import { cn } from '../lib/utils.js'
import { NotificationCenter } from './NotificationCenter.jsx'
import { MenuCount } from './MenuCount.jsx'
import { menuItemClass } from './menuItemClass.js'
import { Button } from './ui/button.jsx'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/dropdown-menu.jsx'
import { Icon } from './ui/icon.jsx'
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from './ui/sheet.jsx'
import { useMenuCounts } from './useMenuCounts.js'
import { ROLE_NAMES, workspaceMenu } from './workspaceMenu.js'

function Brand({ onNavigate }) {
  return <a data-slot="brand" href="#/app" onClick={onNavigate} aria-label="VED, home" className="flex items-center gap-2.5 rounded-md px-2 text-[15px] leading-[1.1] font-semibold text-foreground focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring phone:px-0">
    <img src={vedLogo} alt="" width="56" height="28" className="dark:hidden"/><img src={vedLogoDark} alt="" width="56" height="28" className="hidden dark:block"/><span>VED Electrical<br/>Services</span>
  </a>
}

function MenuItems({ role, route, counts, onNavigate, className, children }) {
  return <nav aria-label={`${ROLE_NAMES[role] || 'VED'} menu`} className={className}>
    <ul className="m-0 flex list-none flex-col gap-0.75 p-0">
      {workspaceMenu(role).map(({ label, icon, href, count, active }) => {
        const here = active(route)
        return <li key={label} className="min-w-0"><a data-slot="menu-item" href={href} onClick={onNavigate} aria-current={here ? 'page' : undefined} className={menuItemClass}>
          <Icon name={icon}/><span className="min-w-0 flex-1">{label}</span><MenuCount value={counts[count]} active={here}/>
        </a></li>
      })}
      {children && <li>{children}</li>}
    </ul>
  </nav>
}

// The profile menu: account, theme and signing out, the same for every role.
function Profile({ session, onNavigate, avatarOnly = false, className }) {
  const { user } = session
  const { resolvedTheme, updatePreferences } = useUserPreferences()
  const [open, setOpen] = useState(false)
  const name = user.display_name || user.email || 'VED user'
  const initials = name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  const dark = resolvedTheme === 'dark'
  return <div className={className}><DropdownMenu open={open} onOpenChange={setOpen}>
    <DropdownMenuTrigger data-slot="menu-item" className={cn(menuItemClass, 'cursor-pointer p-2', avatarOnly && 'phone:w-auto phone:p-1')}>
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground">{initials}</span>
      <span className={cn('min-w-0 flex-1 leading-tight', avatarOnly && 'phone:sr-only')}><span className="block font-semibold wrap-anywhere">{name}</span><span className="block text-[15px] font-normal text-muted-foreground">{ROLE_NAMES[user.role] || user.role}</span></span>
      <Icon name="down" className="size-4.5"/>
    </DropdownMenuTrigger>
    <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
      {user.email && <DropdownMenuLabel className="wrap-anywhere">{user.email}</DropdownMenuLabel>}
      <DropdownMenuItem asChild><a href="#/app/account" onClick={event => { onNavigate(event); setOpen(false) }}><Icon name="person"/>Your account</a></DropdownMenuItem>
      <DropdownMenuCheckboxItem checked={dark} onCheckedChange={checked => updatePreferences({ theme: checked ? 'dark' : 'light' })}><Icon name="moon"/>Dark theme</DropdownMenuCheckboxItem>
      <DropdownMenuSeparator/>
      <DropdownMenuItem disabled={session.isSigningOut} onSelect={() => session.signOut()}><Icon name="sign-out"/>Sign out</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu></div>
}

export function WorkspaceSidebar({ projectRoute, session, navigationBlocked = false }) {
  const { role } = session.user
  const counts = useMenuCounts(role)
  const [open, setOpen] = useState(false)
  const [showBlockedNotice, setShowBlockedNotice] = useState(false)
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  const client = role === 'CLIENT'
  function handleNavigate(event) {
    if (navigationBlocked && event.currentTarget.getAttribute('href') !== window.location.hash) {
      event.preventDefault()
      setShowBlockedNotice(true)
      return
    }
    setShowBlockedNotice(false)
    setOpen(false)
    // A new page starts at its top, not where the last one was scrolled to.
    document.documentElement.scrollTop = 0
  }
  const notice = showBlockedNotice && navigationBlocked && <p role="alert" className="m-0 rounded-md bg-warning-soft px-3 py-2.5 text-[15px] leading-normal text-foreground">Save or cancel your position changes before leaving this editor.</p>
  const menu = { role, route: projectRoute, counts, onNavigate: handleNavigate }

  // The plan editor fills the window, so its menu opens from a button.
  if (projectRoute.view === 'demo-interpretation') return <div className="studio-editor-menu"><Sheet open={open} onOpenChange={setOpen}>
    <SheetTrigger asChild><Button variant="outline" size="icon" aria-label="Open the menu"><Icon name="menu"/></Button></SheetTrigger>
    <SheetContent><SheetTitle className="sr-only">Menu</SheetTitle><SheetDescription className="sr-only">Go to another part of VED.</SheetDescription>
      <Brand onNavigate={handleNavigate}/><MenuItems {...menu}/>{notice}<Profile session={session} onNavigate={handleNavigate} className="mt-auto"/>
    </SheetContent>
  </Sheet></div>

  return <aside className={cn('sticky top-0 flex h-dvh flex-col gap-5.5 overflow-y-auto border-r border-border bg-muted px-3.5 pt-5 pb-3.5 text-foreground phone:static phone:h-auto phone:flex-row phone:flex-wrap phone:items-center phone:justify-between phone:gap-x-2.5 phone:gap-y-2 phone:border-r-0 phone:border-b phone:px-5 phone:py-2.5')}>
    <Brand onNavigate={handleNavigate}/>
    {!client && <Button variant="outline" className="min-[861px]:hidden" aria-expanded={open} aria-controls="workspace-menu" onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'}/>Menu<MenuCount value={total}/></Button>}
    <div id="workspace-menu" className={cn('flex min-h-0 flex-1 flex-col gap-3.5 phone:flex-none phone:basis-full', client ? 'phone:order-last' : !open && 'phone:hidden')}>
      <MenuItems {...menu} className={client ? 'phone:[&>ul]:flex-row phone:[&_li]:flex-1' : undefined}>
        {role === 'DESIGNER' && <NotificationCenter role={role} menuItem/>}
      </MenuItems>
      {notice}
      {!client && <Profile session={session} onNavigate={handleNavigate} className="mt-auto"/>}
    </div>
    {client && <Profile avatarOnly session={session} onNavigate={handleNavigate}/>}
  </aside>
}
