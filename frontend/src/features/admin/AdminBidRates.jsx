import { useState } from 'react'
import { Alert } from '../../components/ui/alert.jsx'
import { Button } from '../../components/ui/button.jsx'
import { Empty, EmptyDescription, EmptyTitle } from '../../components/ui/empty.jsx'
import { FieldError } from '../../components/ui/field.jsx'
import { FormField } from '../../components/ui/form-field.jsx'
import { Input } from '../../components/ui/input.jsx'
import { Loading } from '../../components/ui/loading.jsx'
import { useSend } from '../../lib/useSend.js'
import { EXAMPLE, exampleBid, RATES, readRate } from './bidRates.js'
import { price } from './catalogWords.js'
import { SettingsHeading } from './SettingsHeading.jsx'
import { useSharedSettings } from './useSharedSettings.js'

function RatesForm({ data, save }) {
  const [typed, setTyped] = useState(() => Object.fromEntries(RATES.map(({ key }) => [key, data.settings[key] == null ? '' : String(data.settings[key])])))
  const [tried, setTried] = useState(false), [saved, setSaved] = useState(false)
  const { busy, error, run } = useSend()
  const rates = Object.fromEntries(RATES.map(({ key, max }) => [key, readRate(typed[key], max)]))
  const wrong = Object.values(rates).includes(undefined), empty = RATES.some(({ key }) => data.settings[key] == null)
  const ready = !wrong && !Object.values(rates).includes(null), example = ready && exampleBid(rates)
  async function submit(event) {
    event.preventDefault(); setTried(true); setSaved(false)
    if (busy) return
    if (wrong) { const form = event.currentTarget; setTimeout(() => form.querySelector('[aria-invalid="true"]')?.focus()); return }
    setSaved(await run(() => save(rates)))
  }
  return <>
    <div className="flex flex-col gap-3 not-empty:mb-5">
      {!data.writable && <Alert variant="warning">The rates can’t be changed now, because the database is not set up for the shared settings.</Alert>}
      {empty && <Alert variant="warning">You cannot save a final bid while a rate is empty.</Alert>}
      {saved && <Alert variant="success">The rates are saved. New final bids use them.</Alert>}
    </div>
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-x-14 gap-y-9 max-[900px]:grid-cols-1">
      <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
        {RATES.map(({ key, label, hint, max }) => <FormField key={key} label={label} hint={hint} error={tried && rates[key] === undefined ? `Enter a number${max > 1000 ? '' : ` from 0 to ${max.toLocaleString('en-PH')}`}, with up to 2 decimals.` : ''}>
          {props => <Input inputMode="decimal" autoComplete="off" placeholder="Not set" value={typed[key]} onChange={event => { setSaved(false); setTyped({ ...typed, [key]: event.target.value }) }} {...props}/>}</FormField>)}
        <FieldError>{error}</FieldError>
        <Button type="submit" className="self-start" disabled={busy || !data.writable}>{busy ? 'Saving…' : 'Save rates'}</Button>
      </form>
      <section aria-labelledby="rates-example" className="rounded-xl bg-muted p-6 phone:p-4.5">
        <h3 id="rates-example" className="m-0 text-[19px] leading-tight font-semibold">An example, not a real bid</h3>
        <p className="mt-1.5 mb-3 leading-normal text-muted-foreground">Materials for {price(EXAMPLE.materials, 'PHP')} and a floor of {EXAMPLE.area} m².</p>
        {example ? <dl className="m-0">{[['Materials', example.materials], ['Extra charges', example.charges], ['Labor', example.work], ['Markup', example.added], ['Total', example.total]].map(([name, amount]) => <div key={name} className="flex justify-between gap-4 border-b border-border py-2.5 last:border-b-0 last:font-semibold"><dt>{name}</dt><dd className="m-0 tabular-nums">{price(amount, 'PHP')}</dd></div>)}</dl>
          : <p className="m-0">Fill in the three rates to see what they do.</p>}
      </section>
    </div>
    <p className="mt-6 mb-0 text-muted-foreground">Bids you already saved keep their rates.</p>
  </>
}

/** Labor, extra charges and markup of a final bid. Only an Admin sees the labor rate and the markup. */
export function AdminBidRates() {
  const { data, state, retry, save } = useSharedSettings()
  return <section aria-labelledby="settings-title">
    <SettingsHeading title="Bid rates" intro="The final bid uses these three rates."/>
    {state === 'loading' ? <Loading label="Loading the rates…" rows={3}/> : state === 'error' ? <Empty role="alert"><EmptyTitle>The rates did not load</EmptyTitle><EmptyDescription>VED could not get the shared settings.</EmptyDescription><Button variant="outline" onClick={retry}>Try again</Button></Empty> : <RatesForm data={data} save={save}/>}
  </section>
}
