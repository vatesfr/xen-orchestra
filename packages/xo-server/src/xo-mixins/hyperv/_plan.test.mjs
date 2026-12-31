import { strict as assert } from 'node:assert'
import test from 'node:test'

import { assertImportable, assertSourceUnchanged, planFinalPass, planPasses } from './_plan.mjs'

const { describe, it } = test

const file = (path, props) => ({ path, size: 1024, logicalSectorSize: 512, ...props })
const disk = (key, paths, props) => ({
  key,
  label: `disk ${key}`,
  chain: paths.map(path => file(path)),
  chainPaths: paths,
  format: 'vhdx',
  isPassThrough: false,
  isShared: false,
  ...props,
})
const vm = props => ({
  id: 'vm-guid',
  name: 'vm',
  state: 'Off',
  powerState: 'poweredOff',
  disks: [disk('scsi0:0', ['C:\\vm\\os.vhdx'])],
  ...props,
})

describe('assertImportable()', () => {
  it('accepts a VM which is off or running, with VHDX disks', () => {
    assertImportable(vm())
    assertImportable(vm({ state: 'Running', powerState: 'poweredOn' }))
  })

  const refusals = {
    HYPERV_VM_SUSPENDED: vm({ state: 'Saved', powerState: 'suspended' }),
    HYPERV_NO_DISK: vm({ disks: [] }),
    HYPERV_PASS_THROUGH_DISK: vm({
      disks: [disk('scsi0:0', [], { chain: [], format: undefined, isPassThrough: true })],
    }),
    HYPERV_UNREADABLE_DISK: vm({
      disks: [disk('scsi0:0', ['C:\\vm\\missing.vhdx'], { chain: [], error: 'not found' })],
    }),
    HYPERV_SHARED_DISK: vm({ disks: [disk('scsi0:0', ['C:\\vm\\shared.vhdx'], { isShared: true })] }),
    HYPERV_UNSUPPORTED_DISK_FORMAT: vm({ disks: [disk('ide0:0', ['C:\\vm\\os.vhd'], { format: 'vhd' })] }),
    HYPERV_UNSUPPORTED_SECTOR_SIZE: vm({
      disks: [disk('scsi0:0', ['C:\\vm\\4k.vhdx'], { chain: [file('C:\\vm\\4k.vhdx', { logicalSectorSize: 4096 })] })],
    }),
  }
  for (const [code, metadata] of Object.entries(refusals)) {
    it(`refuses with ${code}`, () => {
      assert.throws(
        () => assertImportable(metadata),
        error => error.code === code && error.vmId === 'vm-guid'
      )
    })
  }

  it('refuses a disk whose files are on several volumes or shares', () => {
    for (const paths of [
      ['D:\\golden\\base.vhdx', 'C:\\vm\\os.avhdx'],
      ['\\\\nas\\vms\\base.vhdx', 'C:\\vm\\os.avhdx'],
      ['\\\\nas\\vms\\base.vhdx', '\\\\nas\\other\\os.avhdx'],
    ]) {
      assert.throws(() => assertImportable(vm({ disks: [disk('scsi0:0', paths)] })), {
        code: 'HYPERV_CHAIN_ON_SEVERAL_SHARES',
        disk: 'scsi0:0',
      })
    }
  })

  it('accepts a disk whose files are in several directories of a share, whatever the case', () => {
    assertImportable(vm({ disks: [disk('scsi0:0', ['C:\\golden\\base.vhdx', 'c:\\vm\\os.avhdx'])] }))
    assertImportable(
      vm({ disks: [disk('scsi0:0', ['\\\\nas\\vms\\golden\\base.vhdx', '\\\\NAS\\VMS\\vm\\os.avhdx'])] })
    )
  })

  it('refuses two disks made from the same file', () => {
    const metadata = vm({
      disks: [
        disk('scsi0:0', ['C:\\vm\\golden.vhdx', 'C:\\vm\\a.vhdx']),
        disk('scsi0:1', ['c:\\VM\\Golden.vhdx', 'C:\\vm\\b.vhdx']),
      ],
    })

    assert.throws(() => assertImportable(metadata), {
      code: 'HYPERV_FILE_OF_SEVERAL_DISKS',
      disks: ['scsi0:0', 'scsi0:1'],
      message: /scsi0:0 and scsi0:1.*Golden\.vhdx/,
    })
  })

  it('names the disk it refuses, the other ones being importable', () => {
    const metadata = vm({
      disks: [disk('scsi0:0', ['C:\\vm\\os.vhdx']), disk('scsi0:1', ['C:\\vm\\data.vhd'], { format: 'vhd' })],
    })
    assert.throws(() => assertImportable(metadata), { disk: 'scsi0:1', message: /scsi0:1.*Convert-VHD/ })
  })
})

describe('planPasses()', () => {
  const BASE = 'C:\\vm\\os.vhdx'
  const FROZEN = 'C:\\vm\\os_1.avhdx'
  const ATTACHED = 'C:\\vm\\os_2.avhdx'
  const paths = chain => chain.map(file => file.diskPath)

  it('reads every file of a VM which is off in one pass', () => {
    const { isRunning, chainsByKey, coldChainsByKey, chainsToCheck } = planPasses(
      vm({ disks: [disk('scsi0:0', [BASE, ATTACHED])] })
    )

    assert.equal(isRunning, false)
    assert.deepEqual(paths(chainsByKey['scsi0:0']), [BASE, ATTACHED])
    assert.deepEqual(coldChainsByKey, chainsByKey)
    assert.deepEqual(chainsToCheck, chainsByKey)
    assert.deepEqual(chainsByKey['scsi0:0'], [
      { diskPath: BASE, capacity: 1024, label: 'disk scsi0:0', isAttached: false },
      { diskPath: ATTACHED, capacity: 1024, label: 'disk scsi0:0', isAttached: true },
    ])
  })

  it('leaves the attached file of a running VM to the second pass', () => {
    const { isRunning, chainsByKey, coldChainsByKey, chainsToCheck } = planPasses(
      vm({ powerState: 'poweredOn', disks: [disk('scsi0:0', [BASE, FROZEN, ATTACHED])] })
    )

    assert.equal(isRunning, true)
    assert.deepEqual(paths(chainsByKey['scsi0:0']), [BASE, FROZEN, ATTACHED])
    assert.deepEqual(paths(coldChainsByKey['scsi0:0']), [BASE, FROZEN])
    assert.deepEqual(paths(chainsToCheck['scsi0:0']), [BASE, FROZEN])
    // only the file the VM writes is the attached one
    assert.deepEqual(
      chainsByKey['scsi0:0'].map(file => file.isAttached),
      [false, false, true]
    )
    assert.equal(
      coldChainsByKey['scsi0:0'].some(file => file.isAttached),
      false
    )
  })

  it('imports in the second pass a disk of a running VM added after its checkpoint', () => {
    const { coldChainsByKey, chainsToCheck } = planPasses(
      vm({ powerState: 'poweredOn', disks: [disk('scsi0:0', [BASE, ATTACHED]), disk('scsi0:1', ['C:\\vm\\new.vhdx'])] })
    )

    assert.deepEqual(coldChainsByKey['scsi0:1'], [])
    assert.deepEqual(paths(chainsToCheck['scsi0:1']), ['C:\\vm\\new.vhdx'])
  })

  it('keeps the order of the disks, which is their position in the VM', () => {
    const { chainsByKey } = planPasses(vm({ disks: [disk('scsi0:1', [BASE]), disk('ide0:0', [ATTACHED])] }))

    assert.deepEqual(Object.keys(chainsByKey), ['scsi0:1', 'ide0:0'])
  })
})

describe('planFinalPass()', () => {
  const BASE = 'C:\\vm\\os.vhdx'
  const FROZEN_BY_XO = 'C:\\vm\\os_1.avhdx'
  const FROZEN_SINCE = 'C:\\vm\\os_2.avhdx'
  const ATTACHED = 'C:\\vm\\os_3.avhdx'
  const paths = chain => chain.map(file => file.diskPath)

  it('reads the files of the source as they are once it is off, not as they were for the first pass', () => {
    // the first pass was planned while the source was attached to FROZEN_SINCE
    const first = planPasses(
      vm({ powerState: 'poweredOn', disks: [disk('scsi0:0', [BASE, FROZEN_BY_XO, FROZEN_SINCE])] })
    )
    assert.deepEqual(paths(first.coldChainsByKey['scsi0:0']), [BASE, FROZEN_BY_XO])

    // a checkpoint has been taken, and a disk attached, before the source was stopped
    const chainsByKey = planFinalPass(
      vm({
        disks: [disk('scsi0:0', [BASE, FROZEN_BY_XO, FROZEN_SINCE, ATTACHED]), disk('scsi0:1', ['C:\\vm\\new.vhdx'])],
      })
    )

    assert.deepEqual(paths(chainsByKey['scsi0:0']), [BASE, FROZEN_BY_XO, FROZEN_SINCE, ATTACHED])
    assert.equal(chainsByKey['scsi0:0'].at(-1).isAttached, true)
    assert.deepEqual(paths(chainsByKey['scsi0:1']), ['C:\\vm\\new.vhdx'])
  })

  it('refuses a source which is not off', () => {
    assert.throws(() => planFinalPass(vm({ state: 'Running', powerState: 'poweredOn' })), {
      code: 'HYPERV_SOURCE_NOT_OFF',
      vmId: 'vm-guid',
    })
    assert.throws(() => planFinalPass(vm({ state: 'Saved', powerState: 'suspended' })), { code: 'HYPERV_VM_SUSPENDED' })
  })

  it('refuses a source which can no longer be imported', () => {
    const metadata = vm({ disks: [disk('scsi0:0', [BASE]), disk('scsi0:1', ['C:\\vm\\added.vhd'], { format: 'vhd' })] })

    assert.throws(() => planFinalPass(metadata), { code: 'HYPERV_UNSUPPORTED_DISK_FORMAT', disk: 'scsi0:1' })
  })
})

describe('assertSourceUnchanged()', () => {
  const BASE = 'C:\\vm\\os.vhdx'
  const ATTACHED = 'C:\\vm\\os_1.avhdx'
  const read = vm({ disks: [disk('scsi0:0', [BASE, ATTACHED]), disk('scsi0:1', ['C:\\vm\\data.vhdx'])] })

  it('accepts a source which is still off, attached to the same files', () => {
    assertSourceUnchanged(read, structuredClone(read))
  })

  it('refuses a source started while it was read', () => {
    assert.throws(() => assertSourceUnchanged(read, { ...read, state: 'Running', powerState: 'poweredOn' }), {
      code: 'HYPERV_SOURCE_CHANGED',
      state: 'Running',
      message: /has been started while its disks were read/,
    })
  })

  it('refuses a source whose disk is attached to another file', () => {
    const current = vm({
      disks: [disk('scsi0:0', [BASE, ATTACHED, 'C:\\vm\\os_2.avhdx']), disk('scsi0:1', ['C:\\vm\\data.vhdx'])],
    })

    assert.throws(() => assertSourceUnchanged(read, current), {
      code: 'HYPERV_SOURCE_CHANGED',
      disk: 'scsi0:0',
      attachedPath: ATTACHED,
      currentAttachedPath: 'C:\\vm\\os_2.avhdx',
    })
  })

  it('refuses a source which lost a disk', () => {
    const current = vm({ disks: [disk('scsi0:0', [BASE, ATTACHED])] })

    assert.throws(() => assertSourceUnchanged(read, current), {
      code: 'HYPERV_SOURCE_CHANGED',
      disk: 'scsi0:1',
      message: /no longer in the VM/,
    })
  })
})
