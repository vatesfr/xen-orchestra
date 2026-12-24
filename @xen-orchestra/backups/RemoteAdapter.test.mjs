import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { RemoteAdapter } from './RemoteAdapter.mjs'

const adapterWithBackups = backupsByVm => {
  const adapter = new RemoteAdapter({})
  adapter.listAllVmBackups = async () => backupsByVm
  return adapter
}

describe('RemoteAdapter#getTotalBackupSize()', () => {
  it('sums the backups of all the VMs, using `size` when the size on disk is unknown', async () => {
    const adapter = adapterWithBackups({
      vm1: [
        { mode: 'full', size: 10, sizeOnDisk: 5 },
        { mode: 'full', size: 20 },
      ],
      vm2: [{ mode: 'delta', size: 100, vhds: { ref: 'disk.vhd' }, vhdsSizeOnDisk: { ref: 40 } }],
    })

    assert.deepEqual(await adapter.getTotalBackupSize(), { onDisk: 65 })
  })

  it('ignores the backups without any size, instead of returning NaN', async () => {
    const adapter = adapterWithBackups({
      vm1: [{ mode: 'full' }, { mode: 'full', size: 20 }],
      vm2: [{ mode: 'delta', vhds: { ref: 'disk.vhd' } }],
    })

    assert.deepEqual(await adapter.getTotalBackupSize(), { onDisk: 20 })
  })
})
