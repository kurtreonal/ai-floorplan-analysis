// T3.4b (panel items S22-S24): labor and markup lines from the server's bid summary.
// Nothing is calculated here. Rates appear only when the summary carries them (the
// Admin's copy); Designers and Clients get amounts only (user decision, 22 December 2026).
export function bidLines(bid) {
  if (!bid) return null
  if (bid.kind === 'preview') {
    const part = (value, set, unset) => value == null ? unset : set(value)
    const parts = [part(bid.labor_rate_per_square_meter, v => `labor ${v} per m²`, 'labor rate not set'),
      part(bid.extra_charge_percent, v => `extra charges ${v}% of materials`, 'extra charges not set'),
      part(bid.markup_percent, v => `markup ${v}%`, 'markup not set')]
    const outdated = bid.outdated ? 'The last final bid used an earlier approved BOM, so it no longer applies. ' : ''
    return { binding: false, note: `${outdated}Labor and markup preview, not binding: ${parts.join(', ')}. Labor is added when the Admin finalizes the bid with the floor area.` }
  }
  const rates = 'labor_rate' in bid
  const label = (name, detail) => rates ? `${name} (${detail})` : name
  return { binding: true, currency: bid.currency, total: bid.grand_total, lines: [
    [label('Extra charges', `${bid.extra_charge_percent}% of materials`), bid.extra_charge_amount],
    [label('Labor', `${bid.floor_area_square_meters} m² × ${bid.currency} ${bid.labor_rate}`), bid.labor_amount],
    [label('Markup', `${bid.markup_percent}%`), bid.markup_amount],
  ] }
}
