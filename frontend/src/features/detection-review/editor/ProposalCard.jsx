import { Badge } from '../../../components/ui/badge.jsx'
import { roomAt } from '../deviceScores.js'
import { CardTitle, Facts, Note, Question, SmallButton } from './CardParts.jsx'

/** A device a placement rule suggests. It is not on the plan until the designer says yes. */
export function ProposalCard({ editor }) {
  const { canEdit, draft, presentations, selectedEntity: proposal, acceptSuggestedDevices, removeSuggestedDevices } = editor, { rule } = proposal
  const place = roomAt(proposal.center, draft.rooms), alike = draft.proposals.filter(item => item.rule.id === rule.id && item.rule.version === rule.version).map(item => item.id)
  return <>
    <CardTitle note={place ? `Suggested in ${place}` : 'Suggested'}>{presentations[proposal.id].name}</CardTitle>
    <Question title="Put it on the plan?" actions={canEdit && <><SmallButton variant="secondary" onClick={() => acceptSuggestedDevices([proposal.id])}>Yes, add it</SmallButton><SmallButton onClick={() => removeSuggestedDevices([proposal.id])}>Remove</SmallButton></>}>It does not count until you add it. You can move it after that.</Question>
    <Facts items={[['Rule', rule.description], ['Source', rule.source], ['Status', rule.status === 'confirmed' ? 'Confirmed by VED' : <><Badge variant="warning">Reference</Badge> VED has not confirmed it yet.</>]]}/>
    {canEdit && alike.length > 1 && <div className="flex flex-wrap gap-2"><SmallButton onClick={() => acceptSuggestedDevices(alike)}>Add all {alike.length} of this rule</SmallButton><SmallButton onClick={() => removeSuggestedDevices(alike)}>Remove all {alike.length}</SmallButton></div>}
    {!canEdit && <Note>Only the plan’s designer can answer it.</Note>}
  </>
}
