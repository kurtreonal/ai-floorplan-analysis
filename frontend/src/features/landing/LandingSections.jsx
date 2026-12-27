import { useEffect, useRef, useState } from 'react'
import vedLogo from '../../assets/ved-logo.webp'
import { Icon } from '../../components/ui/icon.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table.jsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx'
import { cn } from '../../lib/utils.js'
import { House3D } from './House3D.jsx'
import { DevicePhoto, SamplePlan } from './SampleArt.jsx'
import { DEVICES, HOUSE } from './house.js'

export const WIDTH = 'mx-auto w-full max-w-310 px-8 max-[900px]:px-5'
export const HALVES = 'grid grid-cols-2 gap-10 max-[900px]:grid-cols-1 max-[900px]:gap-6.5'
const AREA = `${HOUSE.width * HOUSE.depth} m²`

export function Section({ className, children, ...props }) {
  return <section tabIndex={props.id ? -1 : undefined} className={cn('scroll-mt-16 py-23 outline-none max-[900px]:scroll-mt-14 max-[900px]:py-20', className)} {...props}><div className={WIDTH}>{children}</div></section>
}
/** A section heading. It is uncovered line by line, once, when it first comes into view. */
export function Title({ className, ...props }) {
  const heading = useRef(null)
  useEffect(() => {
    const element = heading.current
    if (!('IntersectionObserver' in window) || element.getBoundingClientRect().top < window.innerHeight * 0.9) return undefined
    element.style.opacity = 0
    const watcher = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { element.style.opacity = ''; element.classList.add('text-wipe'); watcher.disconnect() } }, { threshold: 0.4 })
    watcher.observe(element)
    return () => { watcher.disconnect(); element.style.opacity = '' }
  }, [])
  return <h2 ref={heading} className={cn('text-[clamp(32px,4vw,54px)] leading-[1.06] font-bold tracking-[-.025em] text-balance', className)} {...props}/>
}

/** Rises a little, once, when it first comes into view. */
export function Rise(props) {
  const box = useRef(null)
  useEffect(() => {
    const element = box.current
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches || element.getBoundingClientRect().top < window.innerHeight * 0.9) return undefined
    const rise = element.animate([{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' })
    rise.pause()
    const watcher = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { rise.play(); watcher.disconnect() } }, { threshold: 0.15 })
    watcher.observe(element)
    return () => { watcher.disconnect(); rise.cancel() }
  }, [])
  return <div ref={box} {...props}/>
}

const STAGES = [
  ['Request', 'Tell VED what you need and what you can spend.', 'Fill in the project details and add your floor plan, or send the plan later.', 'Checks that nothing is missing. If something is, the request comes back to you with a note.', 'VED is checking your request'],
  ['Quotation', 'Get a first price for the work you described.', 'Read the scope and the amount. Approve it, or reject it and say why.', 'Writes the quotation. Each new version is kept, so you can see what changed.', 'Your quotation is ready to read'],
  ['Site visit', 'Let VED see the place.', 'Add the times you are free.', 'Books one of those times and visits the site.', 'Choose the times you are free'],
  ['Design', 'The designer draws your plan.', 'Send a message whenever you have a question.', 'The designer places the devices and wiring. The VED admin checks the plan before you see it.', 'Your plan is being drawn'],
  ['Approval', 'You decide on the plan and its materials.', 'Look at the plan in 3D with the material list and cost. Approve it, or reject it with a reason.', 'Keeps your answer on record. If you reject the plan, the designer changes it.', 'Your plan is ready for your answer'],
  ['Final bid', 'One total for materials, labor and other charges.', 'Approve the final bid, or reject it and say why.', 'Prepares the bid from the plan you approved and starts the work after you approve.', 'Your final bid is ready'],
]

export function HowItGoes() {
  return <Section id="how"><Rise>
    <Title className="mb-8.5">From your request to the final bid</Title>
    <Tabs defaultValue={STAGES[0][0]} orientation="vertical" className="grid grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)] items-start gap-14 max-[900px]:grid-cols-1 max-[900px]:gap-5.5">
      <TabsList aria-label="Project steps" className="flex-wrap gap-x-5 gap-y-0 overflow-visible border-0 after:hidden min-[900px]:flex-col">
        {STAGES.map(([name]) => <TabsTrigger key={name} value={name} className="min-h-11 rounded-md py-2 text-left font-heading focus-visible:outline-offset-2 text-[22px] leading-[1.1] tracking-[-.015em] min-[900px]:min-h-13 min-[900px]:text-[clamp(24px,2.5vw,34px)]">{name}</TabsTrigger>)}
      </TabsList>
      {STAGES.map(([name, summary, you, ved, seen]) => <TabsContent key={name} value={name} className="min-h-105 rounded-lg bg-muted p-[clamp(22px,3vw,40px)]">
        <h3 className="text-[clamp(22px,2.2vw,28px)] leading-tight font-semibold">{summary}</h3>
        <div className={cn(HALVES, 'mt-7 gap-7.5 text-[17px]')}>
          {[['You', you], ['VED', ved]].map(([who, text]) => <div key={who}><h4 className="text-base font-bold">{who}</h4><p className="mt-1.5 mb-0">{text}</p></div>)}
        </div>
        <p className="mt-7.5 mb-0 rounded-lg border border-border bg-background px-5 py-4 text-[19px] font-semibold"><span className="block text-[15px] font-normal text-muted-foreground">What you see in your project</span>{seen}</p>
      </TabsContent>)}
    </Tabs>
  </Rise></Section>
}

const FILES = [['list', 'Material list'], ['plan', '2D plan'], ['view', '3D view'], ['pdf', 'PDF report']]
const ITEMS = [['outlet', 'Outlet', 'pcs'], ['switch', 'Wall switch', 'pcs'], ['light', 'Ceiling light', 'pcs'], ['panel', 'Distribution panel', 'pc']]

function Quantities({ counts, first, amounts = false }) {
  const number = 'text-right tabular-nums'
  return <Table className={amounts ? 'text-[15px]' : undefined}>
    <TableHeader><TableRow>{[first, 'Quantity', 'Unit', amounts && 'Amount'].filter(Boolean).map((name, index) => <TableHead key={name} className={cn('text-foreground', amounts ? 'text-[15px]' : 'text-base', index > 0 && 'text-right')}>{name}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{ITEMS.map(([kind, name, unit]) => <TableRow key={kind}>
      <th scope="row" className="py-1.75 text-left font-normal"><span className="flex items-center gap-3">{!amounts && <DevicePhoto kind={kind} className="h-13"/>}{name}</span></th><TableCell className={number}>{counts[kind]}</TableCell><TableCell className={cn(number, 'text-muted-foreground')}>{unit}</TableCell>
      {amounts && <TableCell><span aria-hidden="true" className="ml-auto block h-2 w-13 rounded-sm bg-border"/><span className="sr-only">Not shown</span></TableCell>}
    </TableRow>)}</TableBody>
  </Table>
}

/** What a client gets for an approved plan, shown with the visitor's own sample plan. */
export function WhatYouReceive({ sample, lit, onLight }) {
  const { counts, devices, meters } = sample, [focus, setFocus] = useState(null)
  const files = {
    list: <>
      <p className="m-0 mb-3 text-muted-foreground">Sample house, {AREA}</p>
      <Quantities counts={counts} first="Item"/>
      <p className="mt-5.5 mb-0 flex justify-between gap-4 rounded-md bg-muted px-4 py-3.5"><span>Length of the wiring route</span><strong className="tabular-nums">{meters} m</strong></p>
      <p className="mt-5 mb-0 text-muted-foreground">Your own list also has the wire, conduit and boxes, with a price for each item.</p>
    </>,
    plan: <div className="relative mt-3.5 aspect-[832/620]"><SamplePlan label="Finished 2D plan with wiring" wired={devices} devices={devices}/></div>,
    view: <>
      <House3D label="Finished plan in 3D" devices={devices} lit={lit} onLight={onLight} focus={focus} onFocus={setFocus} className="mt-3.5 aspect-[832/620] rounded-md"/>
      <p className="mt-3.5 mb-0 text-muted-foreground">Drag to turn it. Select a device to see it up close.</p>
    </>,
    pdf: <div className="mx-auto mt-3.5 max-w-140 border border-input p-[clamp(18px,3vw,32px)] text-[15px]">
      <div className="flex items-start justify-between border-b-2 border-primary pb-3.5"><div><p className="m-0 mb-1 text-lg font-bold">VED Electrical Services</p><p className="m-0">Project: Sample house</p><p className="m-0">Subject: Material estimate</p></div><img src={vedLogo} alt="" width="64" height="32"/></div>
      <div className="mt-2.5"><Quantities counts={counts} first="Material" amounts/></div>
      <p className="mt-4 mb-0 text-muted-foreground">Prices are left out of this sample.</p>
    </div>,
  }
  return <Section className="bg-primary text-primary-foreground">
    <Tabs defaultValue="list" orientation="vertical" className="grid grid-cols-[300px_minmax(0,1fr)] items-start gap-14 max-[900px]:grid-cols-1 max-[900px]:gap-6.5">
      <div>
        <Title>What you receive</Title>
        <p className="mt-3.5 mb-0 text-lg">This is the sample plan from above, finished. Correct a device there and it changes here too.</p>
        <TabsList variant="pill" aria-label="Files you receive" className="mt-5.5 flex-col">{FILES.map(([id, name]) => <TabsTrigger key={id} variant="pill" value={id} className="px-4.5 text-left text-lg hover:bg-white/35">{name}</TabsTrigger>)}</TabsList>
      </div>
      {FILES.map(([id, name]) => <TabsContent key={id} value={id} className="min-h-125 rounded-sm bg-background p-[clamp(20px,3.4vw,44px)] text-foreground"><h3 className="text-[26px] leading-tight font-semibold">{name}</h3>{files[id]}</TabsContent>)}
    </Tabs>
  </Section>
}

const PEOPLE = {
  Client: ['Send a request with a budget and a floor plan', 'See each plan as soon as VED has approved it', 'Approve or reject the plan, the quotation and the final bid', 'Message VED about the project'],
  Designer: ['Correct the devices the software found', 'Draw walls, rooms, devices and wiring in 2D or 3D', 'Send the plan for review', 'Answer messages on assigned projects'],
  'VED admin': ['Check new requests and assign a designer', 'Review every plan before the client sees it', 'Keep the material prices up to date', 'Write the quotations and the final bid'],
}

export function WhoDoesWhat() {
  return <Section><Tabs defaultValue="Client">
    <div className="mb-7.5 flex flex-wrap items-center justify-between gap-x-10 gap-y-4.5">
      <Title>What can each person do?</Title>
      <TabsList variant="pill" aria-label="Choose a person">{Object.keys(PEOPLE).map((name) => <TabsTrigger key={name} variant="pill" value={name}>{name}</TabsTrigger>)}</TabsList>
    </div>
    {Object.entries(PEOPLE).map(([name, tasks]) => <TabsContent key={name} value={name}>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-14 p-0 max-[900px]:grid-cols-1">{tasks.map((task) => <li key={task} className="border-t border-input py-4.5 text-xl leading-snug">{task}</li>)}</ul>
    </TabsContent>)}
  </Tabs></Section>
}

export function WhatToKnow() {
  return <Section className="on-ink bg-secondary text-secondary-foreground"><Rise className={cn(HALVES, 'items-center gap-[clamp(28px,6vw,84px)]')}>
    <div className="text-[19px] text-accent">
      <Title className="text-secondary-foreground">A designer checks what the software finds</Title>
      <p className="mt-5 mb-0">The software reads your plan and suggests where the devices are. It also says how sure it is. The designer corrects the marks, and a VED admin reviews the plan before you see it.</p>
      <p className="mt-7 mb-0">Plans and costs from VED are for planning and estimating. They are not permit-ready drawings.</p>
    </div>
    <div className="rounded-lg bg-background p-4.5 text-foreground">
      <CloseUp/>
      <dl className="mx-1.5 mt-3.5 mb-1 *:flex *:justify-between *:gap-3 *:py-2.5">
        <div className="border-b border-border"><dt>The software suggests</dt><dd className="m-0 font-semibold">Outlet, 58% sure</dd></div>
        <div><dt>The designer decides</dt><dd className="m-0 flex items-center gap-1.5 font-semibold text-success"><Icon name="check" className="size-4.5"/>Outlet, confirmed</dd></div>
      </dl>
    </div>
  </Rise></Section>
}

// The corner of the plan around the outlet that the software was unsure about.
function CloseUp() {
  return <div className="relative aspect-[220/158] overflow-hidden rounded-md">
    <div className="absolute aspect-[832/620] w-[378.2%] -translate-x-[50.24%] -translate-y-[70.32%]"><SamplePlan labels="none" label="An outlet mark on the living room wall" wired={DEVICES} devices={DEVICES}/></div>
    <span aria-hidden="true" className="absolute top-[30.4%] left-[38.2%] aspect-square w-[23.6%] rounded-[16%] border-[clamp(4px,.7vw,9px)] border-primary"/>
  </div>
}

const QUESTIONS = [
  ['Which files can I send?', 'PDF, JPG or PNG. VED keeps your original file unchanged and works on a copy.'],
  ['What if I do not have a floor plan yet?', 'You can still send the request and add the plan later. If there is no plan at all, the designer can draw one from your measurements.'],
  ['How do I get an account?', 'Register with your email or with Google. VED checks each new account and emails you when it is open.'],
  ['Does the final bid include labor?', 'Yes. It adds labor and other charges to the materials in the plan you approved.'],
  ['Who can see my project?', 'You, the VED admins and the designer assigned to your project.'],
  ['Can I use the plan for a permit?', 'No. It is for planning and estimating. A licensed engineer must review it before installation or permit use.'],
]

export function Questions() {
  return <Section id="questions"><div className="grid grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)] items-start gap-14 max-[900px]:grid-cols-1 max-[900px]:gap-5.5">
    <Title>Questions <br/>before you start</Title>
    <div>{QUESTIONS.map(([question, answer], index) => <details key={question} open={index === 0} className="group/question border-b border-border">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-5 rounded-md py-5 text-[19px] leading-snug font-semibold focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">{question}<Icon name="down" className="size-5.5 transition-transform duration-200 group-open/question:rotate-180"/></summary>
      <p className="m-0 max-w-[44em] animate-in pr-10 pb-5.5 text-[17px] duration-200 fade-in-0 slide-in-from-top-1.5">{answer}</p>
    </details>)}</div>
  </div></Section>
}
