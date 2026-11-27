import { formatProxyAddress } from '@/modules/appliance/utils/xoa-proxy-address.util.ts'

describe('formatProxyAddress', () => {
  it('joins the host and the port', () => {
    expect(formatProxyAddress({ protocol: 'http:', host: 'proxy.example.org', port: 3128 })).toBe(
      'proxy.example.org:3128'
    )
  })

  it('gives only the host of a proxy without port', () => {
    expect(formatProxyAddress({ protocol: 'http:', host: 'proxy.example.org' })).toBe('proxy.example.org')
  })
})
