/** The top of one settings section. `children` are its buttons. */
export function SettingsHeading({ title, intro, children }) {
  return <header className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
    <div className="min-w-0"><h2 id="settings-title" className="m-0 text-[25px] leading-tight font-semibold">{title}</h2>{intro && <p className="mt-1.5 mb-0 max-w-[68ch] leading-normal">{intro}</p>}</div>
    {children}
  </header>
}
