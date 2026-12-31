import type { XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'
import { buildProxyUrl, parseProxyUrlSafely } from '@/modules/appliance/utils/xoa-proxy-url.util.ts'

describe('parseProxyUrlSafely', () => {
  it('reads the protocol, the host and the port', () => {
    expect(parseProxyUrlSafely('http://proxy.example.org:3128')).toEqual({
      protocol: 'http:',
      host: 'proxy.example.org',
      port: 3128,
    })
  })

  it('leaves the port out when the url has none', () => {
    expect(parseProxyUrlSafely('http://proxy.example.org')).toEqual({
      protocol: 'http:',
      host: 'proxy.example.org',
    })
  })

  it('decodes the username and never exposes the password', () => {
    expect(parseProxyUrlSafely('socks5://us%40er:p%3Ass@proxy.example.org:1080')).toEqual({
      protocol: 'socks5:',
      host: 'proxy.example.org',
      port: 1080,
      username: 'us@er',
    })
  })

  it('keeps a username that is not correctly percent-encoded as is', () => {
    expect(parseProxyUrlSafely('http://%E0%A4%A@proxy.example.org')).toEqual({
      protocol: 'http:',
      host: 'proxy.example.org',
      username: '%E0%A4%A',
    })
  })

  it('gives undefined for an invalid url', () => {
    expect(parseProxyUrlSafely('not a url')).toBeUndefined()
  })
})

describe('buildProxyUrl', () => {
  it('percent-encodes the credentials and keeps the protocol', () => {
    expect(
      buildProxyUrl({ protocol: 'socks5:', host: 'proxy.example.org', port: 1080, username: 'us@er', password: 'p:ss' })
    ).toBe('socks5://us%40er:p%3Ass@proxy.example.org:1080')
  })

  it('builds a url without credentials nor port', () => {
    expect(buildProxyUrl({ protocol: 'http:', host: 'proxy.example.org' })).toBe('http://proxy.example.org')
  })

  it('builds a url that parses back to the same proxy, without the password', () => {
    const payload: XoaProxyPayload = {
      protocol: 'http:',
      host: 'proxy.example.org',
      port: 3128,
      username: 'us@er',
      password: 'p:ss',
    }

    expect(parseProxyUrlSafely(buildProxyUrl(payload))).toEqual({
      protocol: 'http:',
      host: 'proxy.example.org',
      port: 3128,
      username: 'us@er',
    })
  })
})
