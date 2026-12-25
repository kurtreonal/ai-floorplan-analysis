/** On a narrow page a row of links scrolls sideways: brings the open one into view, and leaves the page where it is. */
export function showCurrent(row) {
  const open = row?.querySelector('[aria-current]')
  if (!open) return
  const outer = row.getBoundingClientRect(), inner = open.getBoundingClientRect()
  row.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2
}
