const REASONS = { ambiguous_contact: 'two devices lie too close together', partial_source_evidence: 'its line is not clear', no_supported_path_after_search: 'no line to it was found', resource_limit: 'the search stopped before it',
  missing_symbol_bounds: 'its symbol has no clear edge', outside_plan_scope: 'it lies outside the plan', recovery_method_failed: 'the search failed' }

/** How many wires of the drawing the software could follow, and why not the others. */
export function WiringRecoveryStatus({ report, titles = {} }) {
  const skipped = report.unassessed_devices || 0, open = report.devices.filter(device => device.state !== 'observed_recovered'), all = report.devices.length + skipped
  return <>
    <p className="m-0">{all ? `It followed the wires of ${report.devices.length - open.length} of ${all} devices on the drawing. ` : 'It found no wires to follow on the drawing. '}A wire it missed can still be there.</p>
    {open.length > 0 && <details className="mt-2"><summary className="min-h-9 cursor-pointer font-semibold focus-visible:outline-3 focus-visible:outline-ring">The devices it could not follow</summary>
      <ul className="m-0 pl-5">{open.map(device => <li key={device.symbol_id}>{titles[device.symbol_id] || 'A device that is gone'}: {REASONS[device.reason] || 'not clear'}</li>)}</ul></details>}
    {skipped > 0 && <p className="mt-2 mb-0">It stopped before the last {skipped}.</p>}
  </>
}
