import { describe, expect, it } from 'vitest'

import { canonicalLoopbackUrl } from './loopbackOrigin.js'

const API = 'http://localhost:8000'

describe('canonicalLoopbackUrl', () => {
  it('moves a 127.0.0.1 page to the API host name, keeping port, path and hash route', () => {
    expect(canonicalLoopbackUrl('http://127.0.0.1:5173/#/signin?auth_error=x', API))
      .toBe('http://localhost:5173/#/signin?auth_error=x')
  })

  it('moves an IPv6 loopback page to the API host name', () => {
    expect(canonicalLoopbackUrl('http://[::1]:5173/', API)).toBe('http://localhost:5173/')
  })

  it('follows the configured API host when it is 127.0.0.1', () => {
    expect(canonicalLoopbackUrl('http://localhost:5173/#/app', 'http://127.0.0.1:8000'))
      .toBe('http://127.0.0.1:5173/#/app')
  })

  it('leaves a page that already matches the API host alone', () => {
    expect(canonicalLoopbackUrl('http://localhost:5173/#/app', API)).toBeNull()
  })

  it('never redirects deployed or LAN hosts', () => {
    expect(canonicalLoopbackUrl('https://ved.example.com/#/app', API)).toBeNull()
    expect(canonicalLoopbackUrl('http://192.168.1.20:5173/', API)).toBeNull()
    expect(canonicalLoopbackUrl('http://127.0.0.1:5173/', 'https://api.example.com')).toBeNull()
  })

  it('ignores a missing or malformed API base URL', () => {
    expect(canonicalLoopbackUrl('http://127.0.0.1:5173/', '')).toBeNull()
    expect(canonicalLoopbackUrl('http://127.0.0.1:5173/', 'not a url')).toBeNull()
  })
})
