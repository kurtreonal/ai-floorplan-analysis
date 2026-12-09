// Presentation only. API units and measurement calculations keep their stored values.
export function displayUnit(value) {
  return String(value ?? '').replace(/\b(?:meters?|metres?)\b/gi, 'mtrs').replace(/\bpieces?\b/gi, 'pcs').replace(/^m$/, 'mtrs')
}
