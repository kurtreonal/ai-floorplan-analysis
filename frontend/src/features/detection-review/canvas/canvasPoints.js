/** The corners of an outline as the flat list of numbers the canvas draws from. */
export function roomPoints(boundary) {
  return boundary.flatMap((point) => [point.x, point.y])
}
