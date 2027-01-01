/** What to know about sample furniture, also when the plan has some of its `own`. */
export const sampleNote = own => `${own ? 'Some of the' : 'The'} furniture is a sample and is not part of the plan.`
/** What a picture of a plan says about what is only drawn to look at: the floors, sample furniture, and the plan's own. */
export const forShow = (sample, own = false) => `The floors ${own ? 'and the furniture ' : ''}are only for show.${sample ? ` ${sampleNote(own)}` : ''}`

/** The note under a picture, on as many lines as it needs. */
export function noteLines(note, wide, measure) {
  const lines = ['']
  for (const word of note.split(' ')) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word
    if (lines.at(-1) && measure(longer) > wide) lines.push(word); else lines[lines.length - 1] = longer
  }
  return lines
}

/** Saves what the 3D view shows now as a picture, with a note under it that says what it is. */
export async function savePicture(state, caption, name = 'VED-studio.png') {
  if (!state) return
  state.gl.render(state.scene, state.camera)
  const source = state.gl.domElement, factor = Math.min(1, 2048 / Math.max(source.width, source.height)), output = document.createElement('canvas')
  output.width = Math.round(source.width * factor); output.height = Math.round(source.height * factor)
  const context = output.getContext('2d')
  context.drawImage(source, 0, 0, output.width, output.height)
  context.font = '14px sans-serif'
  const lines = noteLines(caption, output.width - 32, text => context.measureText(text).width), high = 28 + lines.length * 20
  context.fillStyle = 'rgba(255,252,246,.95)'; context.fillRect(0, output.height - high, output.width, high)
  context.fillStyle = '#27363a'
  lines.forEach((line, index) => context.fillText(line, 16, output.height - high + 29 + index * 20))
  const blob = await new Promise(resolve => output.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('No image')
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
