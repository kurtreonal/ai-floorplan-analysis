/** One group on a settings page: its name on the left, its content beside it (below it on a phone).
 *  The buttons at the end of a form have no name. */
export function PageSection({ title, intro, children }) {
  return <section className="grid grid-cols-[250px_minmax(0,1fr)] gap-x-10 gap-y-4 border-t border-border py-7 phone:grid-cols-1">
    <div className="phone:empty:hidden">{title && <h2 className="text-[22px] leading-tight font-semibold tracking-[-.01em]">{title}</h2>}{intro && <p className="mt-1.5 mb-0 leading-normal text-muted-foreground">{intro}</p>}</div>
    <div className="flex min-w-0 flex-col gap-4.5">{children}</div>
  </section>
}
