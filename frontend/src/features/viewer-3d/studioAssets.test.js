import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import brandAssets from './deviceVisualAssets.json'
import { studioAsset } from './studioAssets.js'

const key = (name, product) => studioAsset({ classification: { name } }, product)?.key
const file = url => readFileSync(`public${url}`)
describe('the 3D model of a device', () => {
  it.each([
    ['Simplex outlet', 'outlet-1'], ['Duplex 3-prong power outlet', 'outlet-2'], ['UPS convenience outlet', 'outlet-2'], ['Special purpose outlet', 'outlet-1'],
    ['Single data outlet', 'data-1'], ['Duplex data outlet', 'data-2'], ['Telephone outlet', 'data-1'],
    ['One gang device switch', 'switch-1'], ['Two gang device switch', 'switch-2'], ['Three gang device switch', 'switch-3'], ['Three way device switch', 'switch-1'],
    ['1 x 40 watts fluorescent lamp', 'linear-1'], ['2 x 40 watts fluorescent lamp', 'linear-2'], ['Troffer lights', 'troffer'], ['200 mm LED recessed downlight', 'downlight'],
    ['Smoke detector (new)', 'smoke-detector'], ['Heat detector', 'heat-detector'], ['Fire alarm bell', 'fire-bell'], ['Horn with strobe light', 'horn-strobe'],
    ['Pull station', 'pull-station'], ['Panelboard', 'panel'],
  ])('%s is shown as %s', (name, model) => {
    expect(key(name)).toBe(model)
    expect(file(studioAsset({ classification: { name } }).url).subarray(0, 4).toString()).toBe('glTF')
  })
  it('shows no model for what is not a device it knows', () => {
    expect(key('Circuit home-run notation')).toBeUndefined()
    expect(key('Something else')).toBeUndefined()
  })
  it('uses a branded model only for its exact catalog code', () => {
    const code = Object.keys(brandAssets)[0]
    expect(key('Panelboard', { product_identity: { code } })).toBe(brandAssets[code].key)
    expect(key('Panelboard', { product_identity: { code: `${code}-X`, device_type: 'switch_2gang' } })).toBe('switch-2')
  })
  it('has every file it names, none too large to load quickly', () => {
    for (const asset of Object.values(brandAssets)) {
      expect(asset.url).toMatch(/^\/studio-devices\/brands-v4\/[a-z0-9-]+\.glb$/)
      expect(file(asset.url).length).toBeLessThan(250_000)
    }
  })
})
