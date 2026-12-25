import { Button } from '../../components/ui/button.jsx'

/** The heading of one part of the project page, with room for one small action on its right. */
export function PartHeading({ id, title, children, ...props }) {
  return <div className="flex min-h-9 items-center justify-between gap-3"><h2 id={id} className="m-0 text-[22px] leading-tight font-semibold tracking-[-.01em] wrap-anywhere focus-visible:outline-none" {...props}>{title}</h2>{children}</div>
}

/** That small action. `about` completes its name for a screen reader. */
export function PartAction({ about, children, ...props }) {
  return <Button variant="ghost" size="sm" className="-mx-1.5 min-h-9 px-1.5 text-base underline underline-offset-3" aria-label={about && `${children} ${about}`} {...props}>{children}</Button>
}
