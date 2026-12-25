import { useLegendArtwork } from '../legendArtwork.js'

/** The symbol of a device type, as the drawing shows it. */
export function KindPicture({ legendId }) {
  const { image } = useLegendArtwork(legendId)
  return <span aria-hidden="true" className="grid size-6.5 shrink-0 place-items-center">{image && <img src={image.src} alt="" className="max-h-full max-w-full object-contain"/>}</span>
}
