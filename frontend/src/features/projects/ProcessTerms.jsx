import { Checkbox } from '../../components/ui/checkbox.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { PageSection } from '../../components/ui/page-section.jsx'
import { extraChargeText } from './extraCharge.js'

const NUMBERED = /^\s*\d+[.)]\s+/
const LIST = 'm-0 flex max-w-[44em] flex-col gap-1.5 pl-6 leading-normal'

/** The text an Admin wrote in Settings. Lines that start with a number become a list. */
export function TermsText({ body }) {
  const blocks = []
  for (const line of body.split(/\r?\n/)) {
    const list = NUMBERED.test(line), last = blocks.at(-1)
    if (!line.trim()) blocks.push(null)
    else if (last && last.list === list) last.lines.push(line)
    else blocks.push({ list, lines: [line] })
  }
  return <div className="flex max-w-[44em] flex-col gap-3 leading-normal wrap-anywhere">{blocks.filter(Boolean).map(({ list, lines }, index) => list
    ? <ol key={index} start={parseInt(lines[0].trim(), 10)} className={`${LIST} list-decimal`}>{lines.map((line, at) => <li key={at}>{line.replace(NUMBERED, '')}</li>)}</ol>
    : <p key={index} className="m-0 whitespace-pre-line">{lines.join('\n')}</p>)}</div>
}

// The backend checks the version again when the request is sent (T2.2).
export function TermsAgreement({ terms, agreed, onChange, disabled = false, error }) {
  return <div><label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold"><Checkbox name="terms" checked={agreed} disabled={disabled} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? 'terms-error' : undefined} onChange={event => onChange(event.target.checked)}/>I agree to this process and these terms (version {terms.version})</label>
    <FieldError id="terms-error">{error}</FieldError></div>
}

/** What a Client reads before a new request. Until an Admin saves a text there is nothing to agree to. */
export function ProcessTerms({ terms, rules }) {
  return <>
    {terms.version != null ? <PageSection title="Process and terms"><TermsText body={terms.body}/></PageSection>
      : <PageSection title="How it works"><ol className={`${LIST} list-decimal`}>
        <li>Send your request. VED checks it and may return it with a note if something is missing.</li>
        <li>VED assigns a designer and may visit the site.</li>
        <li>VED sends you the plan, its cost and its quotations. You approve or reject them.</li>
        <li>VED starts the work after you approve the final bid.</li>
      </ol></PageSection>}
    <PageSection title="What to prepare"><ul className={`${LIST} list-disc`}>
      <li>The location, a contact number, your budget and the work you need.</li>
      <li>The floor plan as a PDF, JPG or PNG. You can also send it later.</li>
    </ul></PageSection>
    <PageSection title="Extra charges"><p className="m-0">{extraChargeText(rules)}</p></PageSection>
  </>
}
