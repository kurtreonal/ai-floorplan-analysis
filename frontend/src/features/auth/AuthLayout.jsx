import { useEffect, useRef } from 'react'

import vedLogo from '../../assets/ved-logo.png'
import { HousePicture } from '../landing/HouseArt.jsx'

const LIT_ROOMS = new Set(['living', 'kitchen'])

/** The page around sign-in, registration and password recovery: the form, and a picture beside it. */
export function AuthLayout({ children }) {
  return <div data-theme="light" className="grid min-h-svh bg-background text-foreground min-[900px]:grid-cols-2">
    <div className="mx-auto w-full px-5 pt-4 pb-9 min-[900px]:max-w-110 min-[900px]:px-0 min-[900px]:pt-7 min-[900px]:pb-12">
      <a href="#/" aria-label="VED Electrical Services, home page" className="inline-flex min-h-11 items-center gap-3 rounded-md leading-tight font-semibold focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring">
        <img src={vedLogo} alt="" width="64" height="32"/><span>VED Electrical<br/>Services</span>
      </a>
      <main className="mt-[clamp(28px,6vw,64px)] flex flex-col gap-5 leading-normal">{children}</main>
    </div>
    <div aria-hidden="true" className="hidden items-center overflow-hidden bg-muted pl-5 min-[900px]:flex"><HousePicture lit={LIT_ROOMS} className="w-full"/></div>
  </div>
}

/** The page heading. With `focus`, a new step starts here for keyboard and screen reader users. */
export function AuthHeading({ focus = false, children, intro }) {
  const heading = useRef(null)
  useEffect(() => { if (focus) heading.current?.focus() }, [focus])
  return <div>
    <h1 ref={heading} tabIndex={-1} className="text-[38px] leading-[1.05] font-bold tracking-[-.025em] outline-none">{children}</h1>
    {intro && <p className="mt-2.5 mb-0">{intro}</p>}
  </div>
}
