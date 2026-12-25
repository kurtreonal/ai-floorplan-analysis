import { Icon } from './icon.jsx'

/** A button that opens the file window. `check` says why a file can't be used. `multiple` gives a list of files. */
export function FilePick({ name, label, file, accept, check, multiple = false, invalid, describedBy, disabled, onPick }) {
  function pick(event) {
    const chosen = [...event.target.files || []], problems = chosen.map(one => { const problem = check?.(one); return problem ? `${one.name}: ${problem}` : '' })
    if (multiple && chosen.length) onPick(chosen.filter((one, index) => !problems[index]), problems.filter(Boolean).join(' '))
    else if (chosen.length) onPick(problems[0] ? null : chosen[0], problems[0])
    event.target.value = '' // The same file can be chosen again.
  }
  const some = multiple ? 'files' : 'a file'
  return <span className="relative inline-flex min-h-11 items-center justify-center rounded-md border border-input bg-background px-4.5 font-semibold transition-colors duration-150 hover:bg-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ring has-disabled:opacity-50">
    <span aria-hidden="true">{file ? `Change the file${multiple ? 's' : ''}` : `Choose ${some}`}</span>
    <input type="file" name={name} accept={accept} multiple={multiple} disabled={disabled} aria-label={label} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={pick} className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"/>
  </span>
}

/** The name of the chosen file, or what may be chosen. */
export const ChosenFile = ({ file, none }) => file ? <span className="flex min-w-0 items-center gap-1.75 font-semibold wrap-anywhere text-success"><Icon name="check" className="size-4.5"/>{file.name}</span> : <span className="text-[15px] text-muted-foreground">{none}</span>
