import { describe, expect, it } from 'vitest'

import { isLoopbackHostname, isTrustedApiRequest } from './request-trust.js'

function request(headers: Record<string, string>) {
  return { headers }
}

describe('isLoopbackHostname', () => {
  it('accepts localhost, IPv6 loopback and 127/8', () => {
    expect(isLoopbackHostname('localhost')).toBe(true)
    expect(isLoopbackHostname('[::1]')).toBe(true)
    expect(isLoopbackHostname('127.0.0.1')).toBe(true)
    expect(isLoopbackHostname('127.9.8.7')).toBe(true)
  })

  it('rejects everything else', () => {
    expect(isLoopbackHostname('evil.example')).toBe(false)
    expect(isLoopbackHostname('128.0.0.1')).toBe(false)
    expect(isLoopbackHostname('127.0.0.1.evil.example')).toBe(false)
  })
})

describe('isTrustedApiRequest', () => {
  it('accepts a loopback Host without browser markers', () => {
    expect(isTrustedApiRequest(request({ host: '127.0.0.1:59736' }))).toBe(true)
    expect(isTrustedApiRequest(request({ host: 'localhost:59736' }))).toBe(true)
  })

  it('rejects a rebound Host', () => {
    expect(isTrustedApiRequest(request({ host: 'evil.example:59736' }))).toBe(false)
    expect(isTrustedApiRequest(request({}))).toBe(false)
  })

  it('rejects cross-site markers', () => {
    expect(
      isTrustedApiRequest(request({ host: '127.0.0.1:1', 'sec-fetch-site': 'cross-site' })),
    ).toBe(false)
  })

  it('requires an attached Origin to match the Host', () => {
    expect(
      isTrustedApiRequest(request({ host: '127.0.0.1:1', origin: 'http://127.0.0.1:1' })),
    ).toBe(true)
    expect(
      isTrustedApiRequest(request({ host: '127.0.0.1:1', origin: 'http://evil.example' })),
    ).toBe(false)
    expect(isTrustedApiRequest(request({ host: '127.0.0.1:1', origin: 'null' }))).toBe(false)
    expect(
      isTrustedApiRequest(request({ host: '127.0.0.1:1', origin: 'https://127.0.0.1:1' })),
    ).toBe(false)
    expect(
      isTrustedApiRequest(request({ host: '127.0.0.1:1', origin: 'http://a@127.0.0.1:1' })),
    ).toBe(false)
  })
})
