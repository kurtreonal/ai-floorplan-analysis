const LATER = 'You cannot change this answer later.'

/** The words of the box for each thing a Client decides on. `price` is already written out. */
export function decisionWords(kind, { price, agreed } = {}) {
  if (kind === 'plan') return { ask: price ? `One answer covers the plan and the ${price} for materials.` : 'One answer covers the plan and its materials.', sure: 'Approve the plan and its cost?', then: `VED then prepares the final bid. ${LATER}`,
    why: 'What should change?', empty: 'Write what should change, so VED knows what to fix.', hint: `VED reads this before changing the plan. ${LATER}`, reject: 'Reject the plan', done: 'You approved the plan and its cost', kept: 'VED keeps this as your answer.', said: 'You rejected this plan' }
  if (kind === 'bid') return { ask: agreed ? `${agreed} stays the agreed price unless you approve this bid.` : 'If you approve, this becomes the agreed price.', sure: `Approve ${price}?`, then: `This becomes the agreed price, and VED can start the work. ${LATER}`,
    why: 'Why do you reject the bid?', empty: 'Write why, so VED knows what to change.', hint: `VED reads this and can send a new bid. ${LATER}`, reject: 'Reject the bid', done: 'You approved the final bid', kept: `The agreed price is now ${price}.`, said: 'You rejected this bid' }
  return { ask: 'If you approve, this is the agreed price until you approve a final bid.', sure: `Approve ${price}?`, then: `This becomes the agreed price. ${LATER}`,
    why: 'Why do you reject the quotation?', empty: 'Write why, so VED knows what to change.', hint: `VED reads this and can send a new quotation. ${LATER}`, reject: 'Reject the quotation', done: 'You approved the quotation', kept: `The agreed price is ${price}.`, said: 'You rejected this quotation' }
}
