// T4.2 (panel items S10-S12): the Client's decision in words, for the PDF.
const when = value => new Date(value).toLocaleString('en-PH', { dateStyle: 'long', timeStyle: 'short' })

// One line for the PDF. Its built-in font has no peso sign and would print another character.
// undefined: this document has no Client decision; null: the Client has not decided yet.
export function decisionLine(label, decision) {
  if (decision === undefined) return null
  if (!decision) return `${label}: waiting for the Client's decision.`
  const line = `${label}: ${decision.decision} by the Client on ${when(decision.decided_at)}.`
  return decision.reason ? `${line} Reason: ${decision.reason.replace(/₱\s*/g, 'PHP ')}` : line
}
