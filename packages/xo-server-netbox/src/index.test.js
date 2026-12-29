import assert from 'node:assert/strict'
import { test } from 'node:test'

import createPlugin from './index'

const interfaces = '/virtualization/interfaces/'
const macs = '/dcim/mac-addresses/'
const address = 'AA:BB:CC:DD:EE:01'

function setup(version, forbidden = false) {
  const objects = {
    pool1: { type: 'pool', uuid: 'pool1', name_label: 'pool', $pool: 'pool1' },
    vm1: {
      type: 'VM',
      uuid: 'vm1',
      $pool: 'pool1',
      name_label: 'vm',
      name_description: '',
      other: {},
      CPUs: { number: 1 },
      $VBDs: [],
      memory: { dynamic: [0, 2 ** 30] },
      power_state: 'Running',
      tags: [],
      VIFs: ['vif1'],
      addresses: {},
    },
    vif1: { type: 'VIF', uuid: 'vif1', device: '0', MAC: 'aa:bb:cc:dd:ee:01' },
  }
  const tables = {
    '/extras/custom-fields/': [
      {
        name: 'uuid',
        object_types: ['virtualization.cluster', 'virtualization.virtualmachine', 'virtualization.vminterface'],
      },
    ],
    '/virtualization/cluster-types/': [{ id: 1 }],
    [interfaces]: [],
    [macs]: [],
  }
  const calls = []
  let methods
  const plugin = createPlugin({
    xo: {
      getObject: id => objects[id],
      getObjects: ({ filter }) =>
        Object.fromEntries(
          Object.entries(objects).filter(([, o]) => o.type === filter.type && o.$pool === filter.$pool)
        ),
      addApiMethods: m => {
        methods = m
      },
      config: { getOptional: () => true },
      async httpRequest(url, { method, body }) {
        const path = new URL(url).pathname.slice('/api'.length)
        const reply = value => ({ text: async () => JSON.stringify(value) })
        calls.push([method, path])
        if (path === '/status/') return reply({ 'netbox-version': version })
        const rows = (tables[path] ??= [])
        if (method === 'GET') return reply({ results: rows, next: null, count: rows.length })
        if (path === macs && forbidden)
          throw Object.assign(new Error('Forbidden'), { response: { status: 403, ...reply({}) } })
        return reply(
          JSON.parse(body).map(data => {
            const row = method === 'POST' ? { id: rows.length + 1 } : rows.find(item => item.id === data.id)
            if (method === 'POST') rows.push(row)
            if (path === interfaces && version !== '4.1.11') delete data.mac_address
            Object.assign(row, data)
            if (path === interfaces && data.primary_mac_address)
              row.primary_mac_address = tables[macs].find(mac => mac.id === data.primary_mac_address)
            if (path === macs) {
              const vif = tables[interfaces].find(item => item.id === row.assigned_object_id)
              if (method === 'POST') (vif.mac_addresses ??= []).push(row)
            }
            for (const key of ['type', 'cluster', 'virtual_machine'])
              if (typeof data[key] === 'number') row[key] = { id: data[key] }
            if (data.status) row.status = { value: data.status }
            return row
          })
        )
      },
    },
  })
  plugin.configure({ endpoint: 'https://netbox.test', token: 'nbt_x', pools: ['pool1'] }, { loaded: false })
  plugin.load()
  return { sync: () => methods.netbox.synchronize({}), calls, tables, vif: objects.vif1 }
}

for (const version of ['4.2.3', '4.7.0']) {
  test(`assigns a primary MAC once on Netbox ${version}`, async () => {
    const { sync, tables, calls } = setup(version)
    await sync()
    const [nic] = tables[interfaces]
    assert.deepEqual(nic.primary_mac_address, {
      id: 1,
      mac_address: address,
      assigned_object_type: 'virtualization.vminterface',
      assigned_object_id: nic.id,
    })
    calls.length = 0
    await sync()
    assert.deepEqual(
      calls.filter(([method, path]) => path === macs || (path === interfaces && method === 'PATCH')),
      []
    )
  })
}

test('updates the primary MAC or selects an existing secondary MAC', async () => {
  const { sync, tables, vif } = setup('4.3.0')
  await sync()
  vif.MAC = 'AA:BB:CC:DD:EE:02'
  await sync()
  assert.equal(tables[macs].length, 1)
  assert.equal(tables[macs][0].mac_address, vif.MAC)
  const secondary = { id: 2, mac_address: address.toLowerCase() }
  tables[macs].push(secondary)
  tables[interfaces][0].mac_addresses.push(secondary)
  vif.MAC = address
  await sync()
  assert.equal(tables[interfaces][0].primary_mac_address.id, 2)
  assert.equal(tables[macs][0].mac_address, 'AA:BB:CC:DD:EE:02')
})

for (const version of ['4.1.11', '4.2.0', '4.2.1']) {
  test(`avoids creating MAC objects on Netbox ${version}`, async () => {
    const { sync, tables, calls } = setup(version)
    await sync()
    assert.equal(tables[interfaces][0].mac_address, version === '4.1.11' ? address : undefined)
    assert.ok(!calls.some(([, path]) => path === macs))
  })
}

test('continues to IP synchronization when MAC creation is forbidden', async () => {
  const { sync, calls } = setup('4.7.0', true)
  await sync()
  assert.ok(calls.some(([, path]) => path === macs))
  assert.ok(calls.some(([, path]) => path === '/ipam/ip-addresses/'))
})

test('skips missing MAC addresses', async () => {
  const { sync, vif, calls } = setup('4.2.2')
  vif.MAC = null
  await sync()
  vif.MAC = ''
  await sync()
  assert.ok(!calls.some(([, path]) => path === macs))
})
