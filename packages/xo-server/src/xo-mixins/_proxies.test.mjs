import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { invalidParameters, objectAlreadyExists } from 'xo-common/api-errors.js'

import Proxies from './proxies.mjs'

const PROXY_ID = 'a-proxy-id'
const OTHER_PROXY_ID = 'another-proxy-id'
const VM_UUID = '3d0c7bd6-8b7e-4b2a-9c1f-6f0e5d4c3b2a'

const createProxies = proxy => {
  const app = {
    config: { watch: () => {} },
    hooks: { on: () => {} },
  }

  const proxies = new Proxies(app)

  const records = {
    [PROXY_ID]: { id: PROXY_ID, ...proxy },
    [OTHER_PROXY_ID]: { id: OTHER_PROXY_ID, address: '192.168.1.20:443' },
  }
  const updated = []
  proxies._db = {
    first: async properties => {
      const [[key, value]] = Object.entries(typeof properties === 'string' ? { id: properties } : properties)
      const record = Object.values(records).find(record => record[key] === value)
      return record === undefined ? undefined : { ...record }
    },
    update: async record => updated.push({ ...record }),
  }

  // proxy is not reachable from a test
  proxies.callProxyMethod = async () => {
    throw new Error('unreachable')
  }
  proxies.getProxyLicense = async () => {}

  return { proxies, updated }
}

describe('updateProxy', () => {
  for (const [updates, proxy] of [
    [
      { address: null, vmUuid: null },
      { address: '192.168.1.10:443', vmUuid: VM_UUID },
    ],
    [{ address: null }, { address: '192.168.1.10:443' }],
    [{ vmUuid: null }, { vmUuid: VM_UUID }],
  ]) {
    it(`refuses ${JSON.stringify(updates)} on ${JSON.stringify(proxy)} with requireAddressOrVm`, async () => {
      const { proxies, updated } = createProxies(proxy)

      await assert.rejects(proxies.updateProxy(PROXY_ID, updates, { requireAddressOrVm: true }), error =>
        invalidParameters.is(error)
      )
      assert.deepEqual(updated, [])
    })
  }

  it('refuses to set an empty address on a proxy without VM with requireAddressOrVm', async () => {
    const { proxies, updated } = createProxies({ address: '192.168.1.10:443' })

    await assert.rejects(proxies.updateProxy(PROXY_ID, { address: '' }, { requireAddressOrVm: true }), error =>
      invalidParameters.is(error)
    )
    assert.deepEqual(updated, [])
  })

  it('renames a proxy without address nor VM with requireAddressOrVm', async () => {
    const { proxies, updated } = createProxies({})

    await proxies.updateProxy(PROXY_ID, { name: 'My proxy' }, { requireAddressOrVm: true })

    assert.deepEqual(updated, [{ id: PROXY_ID, name: 'My proxy' }])
  })

  it('removes the address with requireAddressOrVm when the proxy keeps its VM', async () => {
    const { proxies, updated } = createProxies({ address: '192.168.1.10:443', vmUuid: VM_UUID })

    await proxies.updateProxy(PROXY_ID, { address: null }, { requireAddressOrVm: true })

    assert.deepEqual(updated, [{ id: PROXY_ID, vmUuid: VM_UUID }])
  })

  // as `deployProxy` does before setting the new VM of the proxy
  it('removes the only VM of a proxy without requireAddressOrVm', async () => {
    const { proxies, updated } = createProxies({ vmUuid: VM_UUID })

    await proxies.updateProxy(PROXY_ID, { vmUuid: null })

    assert.deepEqual(updated, [{ id: PROXY_ID }])
  })

  it('accepts the VM the proxy already has', async () => {
    const { proxies, updated } = createProxies({ vmUuid: VM_UUID })

    await proxies.updateProxy(PROXY_ID, { name: 'My proxy', vmUuid: VM_UUID })

    assert.deepEqual(updated, [{ id: PROXY_ID, name: 'My proxy', vmUuid: VM_UUID }])
  })

  it('refuses the address of another proxy, saying which field conflicts', async () => {
    const { proxies, updated } = createProxies({ vmUuid: VM_UUID })

    await assert.rejects(
      proxies.updateProxy(PROXY_ID, { address: '192.168.1.20:443' }),
      error =>
        objectAlreadyExists.is(error, { objectId: OTHER_PROXY_ID, objectType: 'proxy' }) &&
        error.message === 'A proxy with the address (192.168.1.20:443) is already registered'
    )
    assert.deepEqual(updated, [])
  })
})
