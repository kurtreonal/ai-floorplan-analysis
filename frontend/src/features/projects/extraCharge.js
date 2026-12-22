// T2.4b: the extra charge read from Admin settings. Only this percentage reaches Clients;
// labor rate and markup stay Admin-only (user decision, 21 December 2026).
export function extraChargeText(rules,failed){
  if(failed)return 'Extra charges could not be loaded right now. Admin confirms any charges when reviewing your request.'
  if(!rules)return 'Checking extra charges…'
  if(rules.extra_charge_percent==null)return 'No extra charge is set.'
  return `Extra charge: ${Number(rules.extra_charge_percent)}% of the material estimate is added to the bid.`
}
