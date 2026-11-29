import {useLegendArtwork} from '../detection-review/legendArtwork.js'

export function AdminLegendPreview({id}){
  const {image,status}=useLegendArtwork(id)
  return <span className="admin-legend-preview" title={image?'Source drawing symbol':'Edit this legend to add its source image.'}>{image?<img src={image.src} alt=""/>:<small>{status==='loading'?'Loading…':'No image'}</small>}</span>
}
