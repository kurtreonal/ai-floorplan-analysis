// T2.4b: the extra charge read from Admin settings. Only this percentage reaches Clients;
// labor rate and markup stay Admin-only (user decision, 21 December 2026). `rules` is null when
// they could not be read.
export function extraChargeText(rules) {
  if (!rules) return 'The extra charges could not be loaded now. VED confirms them when it checks your request.'
  if (rules.extra_charge_percent == null) return 'VED has not set an extra charge.'
  return `VED adds ${Number(rules.extra_charge_percent)}% of the material cost to the final bid.`
}
