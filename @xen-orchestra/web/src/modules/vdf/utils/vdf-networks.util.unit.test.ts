import {
  interfaceAddresses,
  isNetworkTag,
  isOnNetworks,
  networkTagFor,
  networkTagLabel,
  strictAdmissionCheck,
} from '@/modules/vdf/utils/vdf-networks.util.ts'
import type { FrontXoVif } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { createNetwork } from '@/test/create-network.ts'
import { OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createVif } from '@/test/create-vif.ts'
import { describe, expect, it } from 'vitest'

describe('network tags', () => {
  it('proposes a tag from the network name', () => {
    expect(networkTagFor('DMZ VLAN 20')).toBe('vdf:net=dmz-vlan-20')
    expect(networkTagFor('  Réseau privé ')).toBe('vdf:net=reseau-prive')
    expect(networkTagFor('***')).toBe('vdf:net=network')
    expect(isNetworkTag(networkTagFor('Pool-wide network associated with eth2'))).toBe(true)
    expect(isNetworkTag('vdf:net=')).toBe(false)
    expect(networkTagLabel('vdf:net=dmz')).toBe('dmz')
  })

  it('matches a network carrying all the tags, any without', () => {
    expect(isOnNetworks(['vdf:net=dmz', 'other'], ['vdf:net=dmz'])).toBe(true)
    expect(isOnNetworks(['vdf:net=backend'], ['vdf:net=dmz'])).toBe(false)
    expect(isOnNetworks([], [])).toBe(true)
  })
})

describe('interfaceAddresses', () => {
  const guest = { '0/ipv4/0': '10.0.20.99', '1/ipv4/0': '10.0.30.5', '1/ipv6/0': 'fe80::1', '1/ipv6/1': 'fd00::5' }

  it("takes a locked VIF's allowed addresses, else the guest's for its device", () => {
    expect(
      interfaceAddresses({ device: '0', lockingMode: 'locked', allowedIpv4Addresses: ['10.0.20.5'] }, guest)
    ).toEqual(['10.0.20.5'])
    expect(interfaceAddresses({ device: '1', lockingMode: 'network_default' }, guest)).toEqual(['10.0.30.5', 'fd00::5'])
    expect(interfaceAddresses({ device: '2', lockingMode: 'unlocked' }, guest)).toEqual([])
  })
})

describe('strict admission pre-check', () => {
  it.each([true, false])(
    'checks configured modes independently of defaultIsLocked=%s and attachment',
    defaultIsLocked => {
      const network = createNetwork({ defaultIsLocked })
      const check = strictAdmissionCheck(network, [
        createVif({ lockingMode: 'network_default', other_config: { 'vdf:locking': 'locked' } }),
        createVif({ lockingMode: 'disabled' }),
        createVif({ lockingMode: 'locked', attached: false }),
        createVif({ lockingMode: 'unlocked' }),
        createVif({ lockingMode: undefined }),
        createVif({ lockingMode: 'future' as FrontXoVif['lockingMode'] }),
        createVif({ lockingMode: 'locked', $pool: OTHER_POOL_ID }),
        createVif({ lockingMode: 'locked', $network: 'other' as typeof network.id }),
      ])

      expect(check).toMatchObject({ total: 6, inherited: 1, excluded: 1 })
      expect(check.blockers.map(({ mode }) => mode)).toEqual(['locked', 'unlocked', 'unknown', 'unknown'])
    }
  )
})
