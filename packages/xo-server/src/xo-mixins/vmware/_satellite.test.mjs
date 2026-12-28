import { strict as assert } from 'node:assert'
import test from 'node:test'

import { chooseSatellite } from './_satellite.mjs'

const { describe, it } = test

const FINGERPRINT = 'af1026001122aabb'
const FILE_NAMES = ['[ds1] vm/vm.vmdk']

const UP = { 'runtime.connectionState': 'connected', 'runtime.inMaintenanceMode': 'false' }
const MAINTENANCE = { 'runtime.connectionState': 'connected', 'runtime.inMaintenanceMode': 'true' }
const DISCONNECTED = { 'runtime.connectionState': 'disconnected', 'runtime.inMaintenanceMode': 'false' }

const satellite = ({ hostId, fingerprint = FINGERPRINT, powerState = 'poweredOn' }) => ({
  'config.annotation': `Xen Orchestra V2V satellite, the next line tells which XO it belongs to\nxo-satellite:${fingerprint}`,
  'runtime.host': hostId,
  'runtime.powerState': powerState,
})

const choose = ({ hosts, mountingHostIds = Object.keys(hosts), turn = 0, vms = {} }) =>
  chooseSatellite({ fileNames: FILE_NAMES, fingerprint: FINGERPRINT, hosts, mountingHostIds, turn, vms })

describe('chooseSatellite', () => {
  it('reuses a running satellite of this XO', () => {
    assert.deepEqual(choose({ hosts: { 'host-1': UP }, vms: { 10: satellite({ hostId: 'host-1' }) } }), {
      vmId: '10',
      isRunning: true,
    })
  })

  it('reuses a satellite which is powered off, telling so', () => {
    assert.deepEqual(
      choose({ hosts: { 'host-1': UP }, vms: { 10: satellite({ hostId: 'host-1', powerState: 'poweredOff' }) } }),
      { vmId: '10', isRunning: false }
    )
  })

  it('reads the host of a VM given as a managed object reference', () => {
    const vms = { 10: satellite({ hostId: { $value: 'host-1', attributes: { type: 'HostSystem' } } }) }
    assert.deepEqual(choose({ hosts: { 'host-1': UP }, vms }), { vmId: '10', isRunning: true })
  })

  it('ignores the satellites of another XO and the other VMs', () => {
    const vms = {
      10: satellite({ hostId: 'host-1', fingerprint: '0000000000000000' }),
      11: { 'config.annotation': 'xo-satellite: not a fingerprint', 'runtime.host': 'host-1' },
      12: { 'runtime.host': 'host-1', 'runtime.powerState': 'poweredOn' },
      13: { 'config.annotation': `some text xo-satellite:${FINGERPRINT}`, 'runtime.host': 'host-1' },
    }
    assert.deepEqual(choose({ hosts: { 'host-1': UP }, vms }), { hostId: 'host-1' })
  })

  it('ignores a satellite on a host which does not mount the datastores of the disks', () => {
    // e.g. moved there by vMotion
    const vms = { 10: satellite({ hostId: 'host-2' }) }
    assert.deepEqual(choose({ hosts: { 'host-1': UP, 'host-2': UP }, mountingHostIds: ['host-1'], vms }), {
      hostId: 'host-1',
    })
  })

  it('ignores a satellite on a host which is disconnected or in maintenance', () => {
    const hosts = { 'host-1': DISCONNECTED, 'host-2': MAINTENANCE, 'host-3': UP }
    const vms = {
      10: satellite({ hostId: 'host-1' }),
      11: satellite({ hostId: 'host-2' }),
      12: satellite({ hostId: 'host-3' }),
    }
    for (let turn = 0; turn < 3; turn++) {
      assert.deepEqual(choose({ hosts, turn, vms }), { vmId: '12', isRunning: true })
    }
  })

  it('takes the satellites in turn, in the order of their ids', () => {
    const hosts = { 'host-1': UP, 'host-2': UP }
    // ids of a vCenter, which JavaScript does not order by itself as it does for integer keys
    const vms = {
      'vm-21': satellite({ hostId: 'host-2' }),
      'vm-10': satellite({ hostId: 'host-1' }),
      'vm-11': satellite({ hostId: 'host-2' }),
    }
    const chosen = [0, 1, 2, 3, 4].map(turn => choose({ hosts, turn, vms }).vmId)
    assert.deepEqual(chosen, ['vm-10', 'vm-11', 'vm-21', 'vm-10', 'vm-11'])
  })

  it('deploys on the first usable host, in the order of their ids', () => {
    const hosts = { 'host-4': UP, 'host-1': MAINTENANCE, 'host-2': DISCONNECTED, 'host-3': UP }
    assert.deepEqual(choose({ hosts }), { hostId: 'host-3' })
    assert.deepEqual(choose({ hosts, turn: 7 }), { hostId: 'host-3' })
  })

  it('accepts the maintenance mode as a boolean', () => {
    const hosts = {
      'host-1': { 'runtime.connectionState': 'connected', 'runtime.inMaintenanceMode': true },
      'host-2': { 'runtime.connectionState': 'connected', 'runtime.inMaintenanceMode': false },
    }
    assert.deepEqual(choose({ hosts }), { hostId: 'host-2' })
  })

  it('ignores a host vSphere tells nothing about', () => {
    assert.deepEqual(choose({ hosts: { 'host-2': UP }, mountingHostIds: ['host-1', 'host-2'] }), { hostId: 'host-2' })
  })

  it('refuses when no host mounts the datastores of all the disks', () => {
    assert.throws(() => choose({ hosts: { 'host-1': UP }, mountingHostIds: [] }), {
      code: 'NO_SATELLITE_HOST',
      message: 'no host mounts the datastores of all these disks: [ds1] vm/vm.vmdk',
    })
  })

  it('refuses when every host mounting them is disconnected or in maintenance', () => {
    assert.throws(
      () =>
        choose({
          hosts: { 'host-1': DISCONNECTED, 'host-2': MAINTENANCE },
          vms: { 10: satellite({ hostId: 'host-1' }) },
        }),
      {
        code: 'NO_SATELLITE_HOST',
        message: 'the hosts mounting the datastores of these disks are disconnected or in maintenance: host-1, host-2',
      }
    )
  })
})
