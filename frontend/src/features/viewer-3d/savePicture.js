/** Saves what the 3D view shows now as a picture, with a line under it that says what it is. */
export async function savePicture(state, caption, name = 'VED-studio.png') {
  if (!state) return
  state.gl.render(state.scene, state.camera)
  const source = state.gl.domElement, factor = Math.min(1, 2048 / Math.max(source.width, source.height)), output = document.createElement('canvas')
  output.width = Math.round(source.width * factor); output.height = Math.round(source.height * factor)
  const context = output.getContext('2d')
  context.drawImage(source, 0, 0, output.width, output.height)
  context.fillStyle = 'rgba(255,252,246,.95)'; context.fillRect(0, output.height - 48, output.width, 48)
  context.fillStyle = '#27363a'; context.font = '14px sans-serif'
  context.fillText(caption, 16, output.height - 19, output.width - 32)
  const blob = await new Promise(resolve => output.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('No image')
  const url = URL.createObjectURL(blob), link = document.createElement('a')
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
