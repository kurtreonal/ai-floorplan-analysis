import { useReducer, useState } from 'react'
import vedLogo from '../../assets/ved-logo.png'
import { Button } from '../../components/ui/button.jsx'
import { Icon } from '../../components/ui/icon.jsx'
import { cn } from '../../lib/utils.js'
import { AskVed } from './AskVed.jsx'
import { HousePicture } from './HouseArt.jsx'
import { HALVES, HowItGoes, Questions, Section, Title, WIDTH, WhatToKnow, WhatYouReceive, WhoDoesWhat } from './LandingSections.jsx'
import { PlanDemo } from './PlanDemo.jsx'
import { LampButtons } from './SampleArt.jsx'
import { START, change, read } from './samplePlan.js'

const LINKS = [['Try a plan', '#try'], ['How it works', '#how'], ['Questions', '#questions'], ['Contact', '#contact']]
const SOURCE = 'https://github.com/kurtreonal/ai-floorplan-analysis' // AGPL-3.0: visitors can get the source
const PICTURE = { x: -20, y: -16, width: 820, height: 660 }

/** The home page: what VED does, with a made-up house to try. It shows quantities, never prices. */
export function LandingPage({ authEnabled, session }) {
  const [state, onChange] = useReducer(change, START)
  const [lit, setLit] = useState(new Set(['living', 'bed2']))
  const sample = read(state)
  const signedIn = session?.status === 'authenticated'
  const account = !authEnabled ? null : signedIn ? ['Open VED', '#/app'] : ['Create an account', '#/register']
  function onLight(room) {
    const next = new Set(lit)
    if (!next.delete(room)) next.add(room)
    setLit(next)
  }
  return <div id="top" data-theme="light" className="overflow-clip bg-background leading-normal text-foreground">
    <Header account={account} signIn={authEnabled && !signedIn}/>
    <main>
      <div className={cn(WIDTH, 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.22fr)] items-center gap-5 pt-6.5 pb-18 max-[900px]:grid-cols-1 max-[900px]:gap-6.5 max-[900px]:pt-5.5 max-[900px]:pb-11')}>
        <div className="*:animate-in *:duration-600 *:ease-settle *:fill-mode-backwards *:fade-in-0 *:slide-in-from-bottom-3.5">
          <h1 className="text-[clamp(42px,5.1vw,72px)] leading-none font-bold tracking-[-.035em] text-balance">See the wiring before the work starts</h1>
          <p className="mt-5.5 mb-0 max-w-[30em] text-xl leading-[1.45] text-accent-muted delay-70">Send VED your floor plan. A designer checks the outlets, switches and lights, plans the wiring in 2D and 3D, and lists the materials with their cost.</p>
          <div className="mt-7.5 flex flex-wrap gap-3 *:min-h-13 *:text-lg delay-140">
            {account && <Button asChild className="px-6"><a href={account[1]}>{account[0]}</a></Button>}
            <Button asChild variant={account ? 'ghost' : 'default'} className={account ? 'px-2 underline underline-offset-3' : 'px-6'}><a href="#try">Try a sample plan</a></Button>
          </div>
        </div>
        <figure className="m-0 animate-in duration-500 fade-in-0">
          <div className="@container relative aspect-[820/660]">
            <HousePicture draw lamps={false} lit={lit} role="img" aria-label="Sample house seen from above, with its wiring" className="absolute inset-0 size-full"/>
            <LampButtons view={PICTURE} lit={lit} onLight={onLight}/>
          </div>
          <figcaption className="text-center text-[15px] text-muted-foreground">Sample house. Select a light to switch it on or off.</figcaption>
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
  </div>
}

function Header({ account, signIn }) {
  const [open, setOpen] = useState(false)
  const link = 'inline-flex min-h-11 items-center rounded-sm font-medium hover:underline underline-offset-3 focus-visible:outline-3 focus-visible:outline-ring'
  return <header className={WIDTH}>
    <div className="flex items-center gap-7.5 py-4.5 max-[900px]:gap-2.5 max-[900px]:py-3">
      <a href="#top" aria-label="VED Electrical Services, home" className="flex min-h-11 items-center gap-3 rounded-md leading-[1.15] font-semibold focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring"><img src={vedLogo} alt="" width="64" height="32"/><span>VED Electrical<br/>Services</span></a>
      <nav aria-label="Main" className="flex flex-1 justify-center gap-6.5 max-[900px]:invisible">{LINKS.map(([name, href]) => <a key={href} href={href} className={cn(link, 'max-[900px]:hidden')}>{name}</a>)}</nav>
      {signIn && <Button asChild variant="ghost" className="max-[900px]:px-2.5"><a href="#/signin">Sign in</a></Button>}
      {account && <Button asChild variant="secondary" className="max-[900px]:hidden"><a href={account[1]}>{account[0]}</a></Button>}
      <Button variant="ghost" size="icon" className="min-[900px]:hidden" aria-label={open ? 'Close the menu' : 'Open the menu'} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} className="size-6"/></Button>
    </div>
    {open && <nav aria-label="Phone menu" className="flex animate-in flex-col border-t border-border pt-2 pb-4 duration-200 fade-in-0 slide-in-from-top-1.5 min-[900px]:hidden" onClick={(event) => { if (event.target.closest('a')) setOpen(false) }}>
      {LINKS.map(([name, href]) => <a key={href} href={href} className={cn(link, 'min-h-12')}>{name}</a>)}
      {account && <Button asChild variant="secondary" className="mt-2"><a href={account[1]}>{account[0]}</a></Button>}
    </nav>}
  </header>
}
