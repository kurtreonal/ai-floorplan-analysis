/** A line along the inside of a room, as triangles [x, y] in a row: it starts `from` the outline and ends `to` further in.
 *  It shows which room is selected and leaves its floor to be seen. */
export function roomOutline(boundary, from, to) {
  const points = boundary.filter((point, index) => { const next = boundary[(index + 1) % boundary.length]; return Math.hypot(next.x - point.x, next.y - point.y) > 1e-6 })
  if (points.length < 3) return []
  const area = points.reduce((sum, a, index) => { const b = points[(index + 1) % points.length]; return sum + a.x * b.y - b.x * a.y }, 0), turn = area > 0 ? 1 : -1
  const inward = points.map((a, index) => { const b = points[(index + 1) % points.length], long = Math.hypot(b.x - a.x, b.y - a.y); return { x: -(b.y - a.y) / long * turn, y: (b.x - a.x) / long * turn } })
  const corners = points.map((point, index) => {
    const one = inward.at(index - 1), two = inward[index], share = Math.max(.35, 1 + one.x * two.x + one.y * two.y) // a very sharp corner stays short
    return off => [point.x + (one.x + two.x) / share * off, point.y + (one.y + two.y) / share * off]
  })
  return corners.flatMap((corner, index) => { const next = corners[(index + 1) % corners.length], [a, b, c, d] = [corner(from), next(from), next(to), corner(to)]; return [a, b, c, a, c, d] })
}
