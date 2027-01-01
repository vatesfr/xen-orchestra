import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Readable } from 'node:stream'
import { invalidParameters } from 'xo-common/api-errors.js'

import IpPools from './ip-pools.mjs'
import ResourceSets from './resource-sets.mjs'
import Vifs from './vifs.mjs'

const VIF_ID = 'f07ab729-c0e8-721c-45ec-f11276377030'
const NEW_VIF_ID = '0d3d4a8f-9c1b-4c55-8d0e-5d6a3c1b2e4f'
const ORIGINAL_MAC = 'aa:bb:cc:dd:ee:ff'
const NEW_MAC = '02:22:33:44:55:66'
const IPV4_ADDRESSES = ['192.168.0.42']
const IPV6_ADDRESSES = ['fe80::42']
const NEW_IP_ADDRESSES = ['10.1.0.9']
const NETWORK = { id: 'network-b', _xapiRef: 'OpaqueRef:network-b' }

const XAPI_VIF = {
  currently_attached: true,
  device: '1',
  ipv4_allowed: IPV4_ADDRESSES,
  ipv6_allowed: IPV6_ADDRESSES,
  locking_mode: 'locked',
  MAC: ORIGINAL_MAC,
  MTU: 9000,
  network: 'OpaqueRef:network',
  other_config: { 'ethtool-tx': 'false', 'xo:sdn-controller:of-rules': '[]' },
  qos_algorithm_params: { kbps: '1000' },
  qos_algorithm_type: 'ratelimit',
  trunks: [10, 20],
  VM: 'OpaqueRef:vm',
}

const EXPECTED_SETTINGS = {
  // the VM is running: the VIF is created unplugged, then plugged
  currently_attached: false,
  device: '1',
  ipv4_allowed: IPV4_ADDRESSES,
  ipv6_allowed: IPV6_ADDRESSES,
  locking_mode: 'locked',
  MTU: 9000,
  network: 'OpaqueRef:network',
  other_config: { 'ethtool-tx': 'false', 'xo:sdn-controller:of-rules': '[]' },
  qos_algorithm_params: { kbps: '1000' },
  qos_algorithm_type: 'ratelimit',
  trunks: [10, 20],
  VM: 'OpaqueRef:vm',
}

/**
 * - `failingMove`: whether `VIF.move` fails
 * - `failingDeletion`: whether `deleteVif` fails
 * - `failingMacs`: MAC addresses for which `VIF_create` fails
 * - `failingAllocation`: whether `allocIpAddresses` fails when booking IP addresses
 * - `failingPlugs`: MAC addresses for which `VIF.plug` fails
 * - `failingDestroy`: whether `VIF.destroy` fails
 * - `powerState`: power state of the VM of the VIF
 */
function createApp({
  failingMove = false,
  failingDeletion = false,
  failingMacs = [],
  failingAllocation = false,
  failingPlugs = [],
  failingDestroy = false,
  powerState = 'Running',
} = {}) {
  const calls = []

  const xapi = {
    call: async (...args) => {
      calls.push(args)
      if (args[0] === 'VIF.destroy' && failingDestroy) {
        throw new Error('VIF.destroy failed')
      }
    },
    callAsync: async (method, ...args) => {
      calls.push([method, ...args])
      if (method === 'VIF.move' && failingMove) {
        throw new Error('VIF.move failed')
      }
      if (method === 'VIF.plug' && failingPlugs.some(mac => args[0] === `OpaqueRef:vif-${mac}`)) {
        throw new Error(`VIF.plug failed for ${args[0]}`)
      }
    },
    editVif: async (id, props) => {
      calls.push(['editVif', id, props])
    },
    deleteVif: async id => {
      calls.push(['deleteVif', id])
      if (failingDeletion) {
        throw new Error('deleteVif failed')
      }
    },
    VIF_create: async (settings, { MAC }) => {
      calls.push(['VIF_create', settings, MAC])
      if (failingMacs.includes(MAC)) {
        throw new Error(`VIF_create failed for ${MAC}`)
      }
      return `OpaqueRef:vif-${MAC}`
    },
    barrier: async ref => ({ uuid: ref === `OpaqueRef:vif-${NEW_MAC}` ? NEW_VIF_ID : 'restored-vif-id' }),
  }

  const app = {
    getObject: (_id, type) =>
      type === 'VM'
        ? { power_state: powerState }
        : {
            $VM: 'vm-id',
            _xapiRef: 'OpaqueRef:vif',
            MAC: ORIGINAL_MAC,
            allowedIpv4Addresses: IPV4_ADDRESSES,
            allowedIpv6Addresses: IPV6_ADDRESSES,
          },
    getXapi: () => xapi,
    getXapiObject: () => XAPI_VIF,
    allocIpAddresses: async (...args) => {
      calls.push(['allocIpAddresses', ...args])
      // only booking fails, releasing (no addresses to book) succeeds
      if (failingAllocation && args[1] !== undefined) {
        throw new Error('allocIpAddresses failed')
      }
    },
  }

  return { app, calls, vifs: new Vifs(app) }
}

/**
 * Same as `createApp`, with the real quota and IP pools mixins: the VIF is on a self-service VM whose
 * resource set is already over its IP pool limit
 */
function createAppOverLimit(options) {
  const { app, vifs } = createApp(options)

  const createStore = value => ({
    createValueStream: () => Readable.from([structuredClone(value)]),
    get: async () => structuredClone(value),
    put: async (_id, newValue) => {
      value = newValue
    },
  })
  const addresses = Object.fromEntries([...IPV4_ADDRESSES, ...IPV6_ADDRESSES].map(ip => [ip, { vifs: [VIF_ID] }]))
  const ipPoolsStore = createStore({ id: 'ip-pool', addresses, networks: ['network'] })
  const resourceSetsStore = createStore({ id: 'set', limits: { 'ipPool:ip-pool': { total: 5, usage: 10 } } })

  Object.assign(app, { apiContext: { permission: 'none' }, hooks: { on() {} } })
  Object.assign(app.getXapi(), {
    getObject: () => ({ $network: { $id: 'network' }, VM: 'OpaqueRef:vm' }),
    xo: { getData: () => 'set' },
  })
  const resourceSets = Object.assign(new ResourceSets(app), { _store: resourceSetsStore })
  const ipPools = Object.assign(new IpPools(app), { _store: ipPoolsStore })
  app.allocateLimitsInResourceSet = (...args) => resourceSets.allocateLimitsInResourceSet(...args)
  app.allocIpAddresses = (...args) => ipPools.allocIpAddresses(...args)

  return {
    getBookings: async () => ({
      usage: (await resourceSetsStore.get()).limits['ipPool:ip-pool'].usage,
      vifs: Object.values((await ipPoolsStore.get()).addresses).map(({ vifs }) => vifs),
    }),
    vifs,
  }
}

describe('Vifs.moveVifToNetwork', () => {
  it('moves the VIF, moves its IP addresses to the IP pools of the new network and applies the props', async () => {
    const { calls, vifs } = createApp()

    await vifs.moveVifToNetwork(VIF_ID, NETWORK, { ipv4Allowed: NEW_IP_ADDRESSES, rateLimit: 42 })
    assert.deepEqual(calls, [
      ['allocIpAddresses', VIF_ID, undefined, [...IPV4_ADDRESSES, ...IPV6_ADDRESSES]],
      ['VIF.move', 'OpaqueRef:vif', 'OpaqueRef:network-b'],
      ['allocIpAddresses', VIF_ID, NEW_IP_ADDRESSES, undefined, undefined],
      ['editVif', VIF_ID, { ipv4Allowed: NEW_IP_ADDRESSES, ipv6Allowed: [], lockingMode: undefined, rateLimit: 42 }],
    ])
  })

  it('clears the allowed IPs and resets the locking mode when they are not provided', async () => {
    const { calls, vifs } = createApp()

    await vifs.moveVifToNetwork(VIF_ID, NETWORK)
    assert.deepEqual(calls.at(-1), [
      'editVif',
      VIF_ID,
      { ipv4Allowed: [], ipv6Allowed: [], lockingMode: 'network_default' },
    ])
  })

  it('keeps the provided locking mode', async () => {
    const { calls, vifs } = createApp()

    await vifs.moveVifToNetwork(VIF_ID, NETWORK, { lockingMode: 'disabled' })
    assert.deepEqual(calls.at(-1), ['editVif', VIF_ID, { ipv4Allowed: [], ipv6Allowed: [], lockingMode: 'disabled' }])
  })

  it('still applies the props when the VIF is moved but its new IP addresses cannot be booked', async () => {
    const { calls, vifs } = createApp({ failingAllocation: true })

    await vifs.moveVifToNetwork(VIF_ID, NETWORK, { ipv4Allowed: NEW_IP_ADDRESSES })
    assert.deepEqual(calls.slice(-2), [
      ['allocIpAddresses', VIF_ID, NEW_IP_ADDRESSES, undefined, undefined],
      ['editVif', VIF_ID, { ipv4Allowed: NEW_IP_ADDRESSES, ipv6Allowed: [], lockingMode: undefined }],
    ])
  })

  it('gives the IP addresses back to the VIF without editing it when the move fails', async () => {
    const { calls, vifs } = createApp({ failingMove: true })

    await assert.rejects(vifs.moveVifToNetwork(VIF_ID, NETWORK, { ipv4Allowed: NEW_IP_ADDRESSES }), {
      message: 'VIF.move failed',
    })
    assert.deepEqual(calls, [
      ['allocIpAddresses', VIF_ID, undefined, [...IPV4_ADDRESSES, ...IPV6_ADDRESSES]],
      ['VIF.move', 'OpaqueRef:vif', 'OpaqueRef:network-b'],
      ['allocIpAddresses', VIF_ID, [...IPV4_ADDRESSES, ...IPV6_ADDRESSES], undefined, true],
    ])
  })
})

describe('Vifs.changeVifMac', () => {
  it('refuses a multicast MAC address without any side effect', async () => {
    const { calls, vifs } = createApp()

    await assert.rejects(vifs.changeVifMac(VIF_ID, '01:00:5e:00:00:01'), invalidParameters.is)
    assert.deepEqual(calls, [])
  })

  it('does nothing when the MAC address is unchanged, whatever its case', async () => {
    const { calls, vifs } = createApp()

    assert.equal(await vifs.changeVifMac(VIF_ID, ORIGINAL_MAC.toUpperCase()), VIF_ID)
    assert.deepEqual(calls, [])
  })

  it('recreates the VIF with the new MAC address and the same settings, and moves its IP addresses', async () => {
    const { calls, vifs } = createApp()

    assert.equal(await vifs.changeVifMac(VIF_ID, NEW_MAC), NEW_VIF_ID)
    assert.deepEqual(calls, [
      ['allocIpAddresses', VIF_ID, undefined, [...IPV4_ADDRESSES, ...IPV6_ADDRESSES]],
      ['deleteVif', VIF_ID],
      ['VIF_create', EXPECTED_SETTINGS, NEW_MAC],
      ['VIF.plug', `OpaqueRef:vif-${NEW_MAC}`],
      ['allocIpAddresses', NEW_VIF_ID, [...IPV4_ADDRESSES, ...IPV6_ADDRESSES], undefined, true],
    ])
  })

  it('keeps currently_attached without plugging the VIF when the VM is suspended', async () => {
    const { calls, vifs } = createApp({ powerState: 'Suspended' })

    assert.equal(await vifs.changeVifMac(VIF_ID, NEW_MAC), NEW_VIF_ID)
    assert.deepEqual(calls.slice(2), [
      ['VIF_create', { ...EXPECTED_SETTINGS, currently_attached: true }, NEW_MAC],
      ['allocIpAddresses', NEW_VIF_ID, [...IPV4_ADDRESSES, ...IPV6_ADDRESSES], undefined, true],
    ])
  })

  it('gives the IP addresses back to the VIF when its deletion fails', async () => {
    const { calls, vifs } = createApp({ failingDeletion: true })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), { message: 'deleteVif failed' })
    assert.deepEqual(calls, [
      ['allocIpAddresses', VIF_ID, undefined, [...IPV4_ADDRESSES, ...IPV6_ADDRESSES]],
      ['deleteVif', VIF_ID],
      ['allocIpAddresses', VIF_ID, [...IPV4_ADDRESSES, ...IPV6_ADDRESSES], undefined, true],
    ])
  })

  it('restores the VIF with its original MAC address when the recreation fails, and gives its new ID', async () => {
    const { calls, vifs } = createApp({ failingMacs: [NEW_MAC] })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), {
      message: `VIF_create failed for ${NEW_MAC}`,
      restoredVifId: 'restored-vif-id',
    })
    assert.deepEqual(calls.slice(2), [
      ['VIF_create', EXPECTED_SETTINGS, NEW_MAC],
      ['VIF_create', EXPECTED_SETTINGS, ORIGINAL_MAC],
      ['VIF.plug', `OpaqueRef:vif-${ORIGINAL_MAC}`],
      ['allocIpAddresses', 'restored-vif-id', [...IPV4_ADDRESSES, ...IPV6_ADDRESSES], undefined, true],
    ])
  })

  it('destroys the new VIF to free its device and restores the VIF when its plug fails', async () => {
    const { calls, vifs } = createApp({ failingPlugs: [NEW_MAC] })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), {
      message: `VIF.plug failed for OpaqueRef:vif-${NEW_MAC}`,
    })
    assert.deepEqual(calls.slice(2), [
      ['VIF_create', EXPECTED_SETTINGS, NEW_MAC],
      ['VIF.plug', `OpaqueRef:vif-${NEW_MAC}`],
      ['VIF.destroy', `OpaqueRef:vif-${NEW_MAC}`],
      ['VIF_create', EXPECTED_SETTINGS, ORIGINAL_MAC],
      ['VIF.plug', `OpaqueRef:vif-${ORIGINAL_MAC}`],
      ['allocIpAddresses', 'restored-vif-id', [...IPV4_ADDRESSES, ...IPV6_ADDRESSES], undefined, true],
    ])
  })

  it('rethrows the plug error, not the destroy one, when the new VIF cannot be destroyed either', async () => {
    const { calls, vifs } = createApp({ failingPlugs: [NEW_MAC], failingDestroy: true })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), {
      message: `VIF.plug failed for OpaqueRef:vif-${NEW_MAC}`,
    })
    assert.deepEqual(calls.slice(3, 6), [
      ['VIF.plug', `OpaqueRef:vif-${NEW_MAC}`],
      ['VIF.destroy', `OpaqueRef:vif-${NEW_MAC}`],
      ['VIF_create', EXPECTED_SETTINGS, ORIGINAL_MAC],
    ])
  })

  it('keeps the restored VIF unplugged and rethrows the original error when its plug fails', async () => {
    const { calls, vifs } = createApp({ failingMacs: [NEW_MAC], failingPlugs: [ORIGINAL_MAC] })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), { message: `VIF_create failed for ${NEW_MAC}` })
    assert.deepEqual(calls.at(-1), [
      'allocIpAddresses',
      'restored-vif-id',
      [...IPV4_ADDRESSES, ...IPV6_ADDRESSES],
      undefined,
      true,
    ])
  })

  it('returns the new VIF ID without restoring it when its IP addresses cannot be allocated', async () => {
    const { calls, vifs } = createApp({ failingAllocation: true })

    assert.equal(await vifs.changeVifMac(VIF_ID, NEW_MAC), NEW_VIF_ID)
    assert.equal(calls.filter(([name]) => name === 'VIF_create').length, 1)
  })

  it('rethrows the original error when the VIF is restored but its IP addresses cannot be allocated', async () => {
    const { vifs } = createApp({ failingMacs: [NEW_MAC], failingAllocation: true })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), { message: `VIF_create failed for ${NEW_MAC}` })
  })

  it('rethrows the original error without any restored VIF ID when the VIF cannot be restored either', async () => {
    const { vifs } = createApp({ failingMacs: [NEW_MAC, ORIGINAL_MAC] })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), error => {
      assert.equal(error.message, `VIF_create failed for ${NEW_MAC}`)
      assert.equal('restoredVifId' in error, false)
      return true
    })
  })
})

describe('Vifs in a resource set over its IP pool limit', () => {
  it('books the IP addresses of the VIF recreated with a new MAC address', async () => {
    const { getBookings, vifs } = createAppOverLimit()

    assert.equal(await vifs.changeVifMac(VIF_ID, NEW_MAC), NEW_VIF_ID)
    assert.deepEqual(await getBookings(), { usage: 10, vifs: [[NEW_VIF_ID], [NEW_VIF_ID]] })
  })

  it('books the IP addresses of the VIF restored after a failed MAC address change', async () => {
    const { getBookings, vifs } = createAppOverLimit({ failingMacs: [NEW_MAC] })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), { message: `VIF_create failed for ${NEW_MAC}` })
    assert.deepEqual(await getBookings(), { usage: 10, vifs: [['restored-vif-id'], ['restored-vif-id']] })
  })

  it('gives the IP addresses back to the VIF when its deletion fails', async () => {
    const { getBookings, vifs } = createAppOverLimit({ failingDeletion: true })

    await assert.rejects(vifs.changeVifMac(VIF_ID, NEW_MAC), { message: 'deleteVif failed' })
    assert.deepEqual(await getBookings(), { usage: 10, vifs: [[VIF_ID], [VIF_ID]] })
  })

  it('gives the IP addresses back to the VIF when its move fails', async () => {
    const { getBookings, vifs } = createAppOverLimit({ failingMove: true })

    await assert.rejects(vifs.moveVifToNetwork(VIF_ID, NETWORK), { message: 'VIF.move failed' })
    assert.deepEqual(await getBookings(), { usage: 10, vifs: [[VIF_ID], [VIF_ID]] })
  })
})
