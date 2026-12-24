import { useReducer, useState } from 'react'
import vedLogo from '../../assets/ved-logo.png'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { cn } from '../../lib/utils.js'
import { AskVed } from './AskVed.jsx'
import { House3D } from './House3D.jsx'
import { HALVES, HowItGoes, Questions, Section, Title, WIDTH, WhatToKnow, WhatYouReceive, WhoDoesWhat } from './LandingSections.jsx'
import { PlanDemo } from './PlanDemo.jsx'
import { useSectionWipe } from './SectionWipe.jsx'
import { DEVICES } from './house.js'
import { START, change, read } from './samplePlan.js'

const LINKS = [['Try a plan', '#try'], ['How it works', '#how'], ['Questions', '#questions'], ['Contact', '#contact']]
const PLACES = { '#top': 'Home', ...Object.fromEntries(LINKS.map(([name, href]) => [href, name])) }
const SOURCE = 'https://github.com/kurtreonal/ai-floorplan-analysis' // AGPL-3.0: visitors can get the source
const ON_DARK = 'text-secondary-foreground hover:bg-secondary-foreground/12 hover:text-secondary-foreground focus-visible:outline-current'

/** The home page: what VED does, with a made-up house to try. It shows quantities, never prices. */
export function LandingPage({ authEnabled, session }) {
  const [state, onChange] = useReducer(change, START)
  const [lit, setLit] = useState(new Set(['living', 'bed2', 'kitchen']))
  const [onClick, bars] = useSectionWipe(PLACES)
  const sample = read(state)
  const signedIn = session?.status === 'authenticated'
  const account = !authEnabled ? null : signedIn ? ['Open VED', '#/app'] : ['Create an account', '#/register']
  function onLight(room) {
    const next = new Set(lit)
    if (!next.delete(room)) next.add(room)
    setLit(next)
  }
  return <div id="top" tabIndex={-1} data-theme="light" onClick={onClick} className="overflow-clip bg-background leading-normal text-foreground outline-none">
    <Header account={account} signIn={authEnabled && !signedIn}/>
    <main>
      <div className="relative bg-secondary text-secondary-foreground">
        <div className={cn(WIDTH, 'pointer-events-none relative z-1 flex flex-col justify-center pt-9 min-[900px]:min-h-[clamp(540px,calc(100svh-76px),860px)] min-[900px]:py-16')}>
          <div className="*:pointer-events-auto *:animate-in *:duration-600 *:ease-settle *:fill-mode-backwards *:fade-in-0 *:slide-in-from-bottom-3.5 min-[900px]:max-w-[42%]">
            <h1 className="text-[clamp(42px,5.1vw,76px)] leading-none font-bold tracking-[-.035em] text-balance">See the wiring before the work starts</h1>
            <p className="mt-5.5 mb-0 max-w-[27em] text-xl leading-[1.45] text-accent delay-70 min-[900px]:max-w-[min(23em,34vw)]">Send VED your floor plan. A designer checks the outlets, switches and lights, plans the wiring in 2D and 3D, and lists the materials with their cost.</p>
            <div className="mt-7.5 flex flex-wrap gap-3 *:min-h-13 *:text-lg delay-140">
              {account && <Button asChild className="px-6 focus-visible:outline-current"><a href={account[1]}>{account[0]}</a></Button>}
              <Button asChild variant={account ? 'ghost' : 'default'} className={account ? cn(ON_DARK, 'px-2 underline underline-offset-3') : 'px-6 focus-visible:outline-current'}><a href="#try">Try a sample plan</a></Button>
            </div>
          </div>
        </div>
        <figure className="m-0 min-[900px]:absolute min-[900px]:inset-y-0 min-[900px]:right-0 min-[900px]:w-[61%]">
          <House3D idle start="dark" label="Sample house at night, seen from above, with its wiring" devices={DEVICES} lit={lit} onLight={onLight} className="h-[min(92vw,560px)] min-[900px]:h-full"/>
          <figcaption className="px-5 pt-1 pb-7 text-[15px] text-accent min-[900px]:absolute min-[900px]:right-32 min-[900px]:bottom-3 min-[900px]:p-0 min-[900px]:leading-11">Sample house. Select a light to switch it on or off.</figcaption>
        </figure>
      </div>
      <Section id="try" className="bg-muted">
        <div className={cn(HALVES, 'mb-6.5 items-end')}><Title>Try it on a sample plan</Title><p className="m-0 max-w-[34em] text-lg">This made-up house shows what happens to a plan after you send it. Correct a device and the count and the wiring length change with it.</p></div>
        <PlanDemo state={state} sample={sample} onChange={onChange} lit={lit} onLight={onLight}/>
      </Section>
      <HowItGoes/>
      <WhatYouReceive sample={sample} lit={lit} onLight={onLight}/>
      <WhoDoesWhat/>
      <WhatToKnow/>
      <Questions/>
      <AskVed/>
    </main>
    <footer className="bg-secondary py-11 text-secondary-foreground"><div className={cn(WIDTH, 'flex flex-wrap items-center justify-between gap-x-10 gap-y-2')}>
      <p className="m-0 font-semibold">VED Electrical Services</p>
      <a href={SOURCE} className="inline-flex min-h-11 items-center rounded-sm underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-current">Source code</a>
    </div></footer>
    {bars}
  </div>
}

function Header({ account, signIn }) {
  const [open, setOpen] = useState(false)
  const link = 'inline-flex min-h-11 items-center rounded-sm font-medium underline-offset-6 decoration-primary decoration-2 hover:underline focus-visible:outline-3 focus-visible:outline-current'
  return <header className="sticky top-0 z-30 bg-secondary text-secondary-foreground"><div className={WIDTH}>
    <div className="flex items-center gap-7.5 py-3.5 max-[900px]:gap-2.5 max-[900px]:py-2.5">
      <a href="#top" aria-label="VED Electrical Services, home" className="flex min-h-11 items-center gap-3 rounded-md leading-[1.15] font-semibold focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-current"><img src={vedLogo} alt="" width="64" height="32" className="rounded-sm bg-secondary-foreground p-1"/><span>VED Electrical<br/>Services</span></a>
      <nav aria-label="Main" className="flex flex-1 justify-center gap-6.5 max-[900px]:invisible">{LINKS.map(([name, href]) => <a key={href} href={href} className={cn(link, 'max-[900px]:hidden')}>{name}</a>)}</nav>
      {signIn && <Button asChild variant="ghost" className={cn(ON_DARK, 'max-[900px]:px-2.5')}><a href="#/signin">Sign in</a></Button>}
      {account && <Button asChild variant="outline" className={cn(ON_DARK, 'border-secondary-foreground/45 bg-transparent max-[900px]:hidden')}><a href={account[1]}>{account[0]}</a></Button>}
      <Button variant="ghost" size="icon" className={cn(ON_DARK, 'min-[900px]:hidden')} aria-label={open ? 'Close the menu' : 'Open the menu'} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} className="size-6"/></Button>
    </div>
    {open && <nav aria-label="Phone menu" className="flex animate-in flex-col border-t border-secondary-foreground/25 pt-2 pb-4 duration-200 fade-in-0 slide-in-from-top-1.5 min-[900px]:hidden" onClick={(event) => { if (event.target.closest('a')) setOpen(false) }}>
      {LINKS.map(([name, href]) => <a key={href} href={href} className={cn(link, 'min-h-12')}>{name}</a>)}
      {account && <Button asChild className="mt-2"><a href={account[1]}>{account[0]}</a></Button>}
    </nav>}
  </div></header>
}
