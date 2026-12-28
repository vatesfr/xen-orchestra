import { strict as assert } from 'node:assert'
import test from 'node:test'

import {
  diskIsAlreadyImported,
  findPreviouslyImportedIndex,
  findUnresumableDisks,
  importMarksOf,
  toUserdevice,
  VDI_DATASTORE_KEY,
  VDI_DISK_PATH_KEY,
  VDI_LEGACY_CID_KEY,
} from './_diskIdentity.mjs'

const { describe, it } = test

// the chain of a running VM, right after XO took its own snapshot: the base disk went
// read-only and the delta became the active disk.
// both advertise the same CID, as observed on ESXi 7: VMware creates the delta with
// `CID = parentCID` and only rewrites it when the disk is closed after being written to
const BASE_DISK = {
  datastoreUrl: '/vmfs/volumes/uuid-1',
  diskPath: 'Linux-AR/Linux-AR.vmdk',
  uid: 'b4cf9e4e',
  parentId: 'ffffffff',
  isFull: true,
}
const DELTA_DISK = {
  datastoreUrl: '/vmfs/volumes/uuid-1',
  diskPath: 'Linux-AR/Linux-AR-000001.vmdk',
  uid: 'b4cf9e4e',
  parentId: 'b4cf9e4e',
  isFull: false,
}
const CHAIN = [BASE_DISK, DELTA_DISK]

const vdi = (other_config, $ref = 'OpaqueRef:vdi') => ({ $ref, other_config })
const importedVdi = disk =>
  vdi({ [VDI_DATASTORE_KEY]: disk.datastoreUrl, [VDI_DISK_PATH_KEY]: disk.diskPath, [VDI_LEGACY_CID_KEY]: disk.uid })

describe('diskIsAlreadyImported', function () {
  it('matches the disk the VDI was imported from', function () {
    assert.notEqual(diskIsAlreadyImported([importedVdi(BASE_DISK)], BASE_DISK, CHAIN), undefined)
  })

  it('does not match another disk of the chain sharing its CID', function () {
    // the regression: matching on the CID alone made the delta look already imported, and
    // the data written since the snapshot was silently left on the VMware side
    assert.equal(diskIsAlreadyImported([importedVdi(BASE_DISK)], DELTA_DISK, CHAIN), undefined)
  })

  it('returns undefined when no VDI holds this disk', function () {
    assert.equal(diskIsAlreadyImported([vdi({})], BASE_DISK, CHAIN), undefined)
    assert.equal(diskIsAlreadyImported([], BASE_DISK, CHAIN), undefined)
  })

  it('ignores a VDI without other_config', function () {
    assert.equal(diskIsAlreadyImported([undefined, vdi(undefined)], BASE_DISK, CHAIN), undefined)
  })

  it('ignores a VDI that XO did not import, even for a disk without a CID', function () {
    // `undefined === undefined` would report the disk as imported and skip its transfer
    const foreignVdi = vdi({ name: 'attached by the user' })

    const noCid = { diskPath: 'Linux-AR/no-cid.vmdk' }

    assert.equal(diskIsAlreadyImported([foreignVdi], noCid, [noCid]), undefined)
  })

  it('tells the disks of a multi-disk VM apart', function () {
    const otherBase = { diskPath: 'Linux-AR/Linux-AR_1.vmdk', uid: 'b4cf9e4e' }
    const vdis = [importedVdi(BASE_DISK), importedVdi(otherBase)]

    assert.equal(
      diskIsAlreadyImported(vdis, BASE_DISK, [BASE_DISK, otherBase]).other_config[VDI_DISK_PATH_KEY],
      BASE_DISK.diskPath
    )
    assert.equal(
      diskIsAlreadyImported(vdis, otherBase, [BASE_DISK, otherBase]).other_config[VDI_DISK_PATH_KEY],
      otherBase.diskPath
    )
  })

  describe('disks sharing a path on different datastores', function () {
    // a VM moved between datastores, or given disks created on another datastore, can hold
    // `vm/vm.vmdk` on both `ds1` and `ds2`
    const onDs1 = { datastore: 'ds1', datastoreUrl: '/vmfs/volumes/uuid-1', diskPath: 'vm/vm.vmdk', uid: 'aaaaaaaa' }
    const onDs2 = { datastore: 'ds2', datastoreUrl: '/vmfs/volumes/uuid-2', diskPath: 'vm/vm.vmdk', uid: 'bbbbbbbb' }

    it('does not match the disk of another datastore', function () {
      assert.equal(diskIsAlreadyImported([importedVdi(onDs1)], onDs2, [onDs1, onDs2]), undefined)
    })

    it('matches each disk with its own VDI', function () {
      const vdis = [importedVdi(onDs1), importedVdi(onDs2)]

      assert.equal(
        diskIsAlreadyImported(vdis, onDs1, [onDs1, onDs2]).other_config[VDI_DATASTORE_KEY],
        onDs1.datastoreUrl
      )
      assert.equal(
        diskIsAlreadyImported(vdis, onDs2, [onDs1, onDs2]).other_config[VDI_DATASTORE_KEY],
        onDs2.datastoreUrl
      )
    })

    it('still matches the disk once its datastore has been renamed', function () {
      const renamed = { ...onDs1, datastore: 'ds1-renamed' }

      assert.notEqual(diskIsAlreadyImported([importedVdi(onDs1)], renamed, [renamed]), undefined)
    })

    it('still matches a disk moved to another datastore between two passes', function () {
      const moved = { ...onDs1, datastore: 'ds3', datastoreUrl: '/vmfs/volumes/uuid-3' }

      assert.notEqual(diskIsAlreadyImported([importedVdi(onDs1)], moved, [moved]), undefined)
      // the other disk keeps its own VDI, the moved one does not take it
      const vdis = [importedVdi(onDs2), importedVdi(onDs1)]
      assert.equal(
        diskIsAlreadyImported(vdis, moved, [moved, onDs2]).other_config[VDI_DATASTORE_KEY],
        onDs1.datastoreUrl
      )
      // even when the VDI of the moved disk is listed first
      assert.equal(
        diskIsAlreadyImported([importedVdi(onDs1), importedVdi(onDs2)], onDs2, [moved, onDs2]).other_config[
          VDI_DATASTORE_KEY
        ],
        onDs2.datastoreUrl
      )
    })

    it('falls back to the path for a VDI imported by an XO that did not store the datastore', function () {
      const noDatastore = vdi({ [VDI_DISK_PATH_KEY]: onDs1.diskPath, [VDI_LEGACY_CID_KEY]: onDs1.uid })

      assert.notEqual(diskIsAlreadyImported([noDatastore], onDs1, [onDs1, onDs2]), undefined)
    })
  })

  describe('VDI imported by an XO that did not store the disk path', function () {
    it('falls back to the CID', function () {
      assert.notEqual(diskIsAlreadyImported([vdi({ [VDI_LEGACY_CID_KEY]: 'b4cf9e4e' })], BASE_DISK, CHAIN), undefined)
    })

    it('does not fall back to the CID once the disk path is known', function () {
      const staleCid = vdi({ [VDI_DISK_PATH_KEY]: 'Linux-AR/Linux-AR_1.vmdk', [VDI_LEGACY_CID_KEY]: 'b4cf9e4e' })

      assert.equal(diskIsAlreadyImported([staleCid], BASE_DISK, CHAIN), undefined)
    })

    it('never matches a delta still carrying the CID of its parent', function () {
      const legacyVdi = vdi({ [VDI_LEGACY_CID_KEY]: 'b4cf9e4e' })

      assert.equal(diskIsAlreadyImported([legacyVdi], DELTA_DISK, CHAIN), undefined)
      // so the transfer restarts from the base disk instead of being skipped altogether
      assert.equal(findPreviouslyImportedIndex([legacyVdi], CHAIN, CHAIN), 0)
    })
  })
})

describe('findPreviouslyImportedIndex', function () {
  it('returns -1 when nothing of the chain has been imported', function () {
    assert.equal(findPreviouslyImportedIndex([], CHAIN, CHAIN), -1)
  })

  it('points at the base disk after the cold transfer, so the delta is still imported', function () {
    // with a CID-based match this returned 1 (the length of the chain minus one), which
    // importDiskChain() reads as 'nothing to import' and returns early
    assert.equal(findPreviouslyImportedIndex([importedVdi(BASE_DISK)], CHAIN, CHAIN), 0)
  })

  it('points at the active disk once the whole chain has been imported', function () {
    assert.equal(findPreviouslyImportedIndex([importedVdi(DELTA_DISK)], CHAIN, CHAIN), CHAIN.length - 1)
  })

  it('returns the deepest imported disk', function () {
    assert.equal(findPreviouslyImportedIndex([importedVdi(DELTA_DISK), importedVdi(BASE_DISK)], CHAIN, CHAIN), 1)
  })
})

describe('toUserdevice', function () {
  it('skips the third position, where the CD drive is', function () {
    assert.deepEqual([0, 1, 2, 3, 4].map(toUserdevice), ['0', '1', '2', '4', '5'])
  })
})

describe('findUnresumableDisks', function () {
  const OTHER_BASE = { diskPath: 'Linux-AR/Linux-AR_1.vmdk', uid: '1a2b3c4d', parentId: 'ffffffff' }
  const CHAINS = { 'scsi0:0': CHAIN, 'scsi0:1': [OTHER_BASE] }
  const VM_DISKS = Object.values(CHAINS).flat()
  const vbd = (userdevice, VDI, type = 'Disk') => ({ type, userdevice, VDI })
  const CD_DRIVE = vbd('3', 'OpaqueRef:NULL', 'CD')

  it('has nothing to report on a new VM', function () {
    assert.deepEqual(findUnresumableDisks([CD_DRIVE], [], CHAINS, VM_DISKS), [])
  })

  it('has nothing to report when every attached disk was imported by XO', function () {
    const vdis = [
      vdi(importedVdi(BASE_DISK).other_config, 'OpaqueRef:a'),
      vdi(importedVdi(OTHER_BASE).other_config, 'OpaqueRef:b'),
    ]
    const vbds = [vbd('0', 'OpaqueRef:a'), vbd('1', 'OpaqueRef:b'), CD_DRIVE]

    assert.deepEqual(findUnresumableDisks(vbds, vdis, CHAINS, VM_DISKS), [])
  })

  it('reports a disk whose position is held by a VDI without import marks', function () {
    // the VDI of scsi0:1 was migrated to another SR: XAPI only keeps `config-drive` in other_config
    const vdis = [vdi(importedVdi(BASE_DISK).other_config, 'OpaqueRef:a'), vdi({}, 'OpaqueRef:b')]
    const vbds = [vbd('0', 'OpaqueRef:a'), vbd('1', 'OpaqueRef:b'), CD_DRIVE]

    assert.deepEqual(findUnresumableDisks(vbds, vdis, CHAINS, VM_DISKS), [
      { node: 'scsi0:1', userdevice: '1', vdiRef: 'OpaqueRef:b' },
    ])
  })

  it('does not report a disk whose position is free: it is imported in full', function () {
    // the previous import failed before creating the VBD of scsi0:1
    const vdis = [vdi(importedVdi(BASE_DISK).other_config, 'OpaqueRef:a')]
    const vbds = [vbd('0', 'OpaqueRef:a'), CD_DRIVE]

    assert.deepEqual(findUnresumableDisks(vbds, vdis, CHAINS, VM_DISKS), [])
  })

  it('resumes a disk from its recognised VDI wherever it is attached, like importDiskChain()', function () {
    // scsi0:0 resumes from the VDI at position 1, scsi0:1 has no VDI and its position is taken
    const vdis = [vdi(importedVdi(BASE_DISK).other_config, 'OpaqueRef:a'), vdi({}, 'OpaqueRef:b')]
    const vbds = [vbd('0', 'OpaqueRef:b'), vbd('1', 'OpaqueRef:a'), CD_DRIVE]

    assert.deepEqual(findUnresumableDisks(vbds, vdis, CHAINS, VM_DISKS), [
      { node: 'scsi0:1', userdevice: '1', vdiRef: 'OpaqueRef:a' },
    ])
  })

  it('reports every disk at once', function () {
    const vdis = [vdi({}, 'OpaqueRef:a'), vdi({}, 'OpaqueRef:b')]
    const vbds = [vbd('0', 'OpaqueRef:a'), vbd('1', 'OpaqueRef:b'), CD_DRIVE]

    assert.deepEqual(findUnresumableDisks(vbds, vdis, CHAINS, VM_DISKS), [
      { node: 'scsi0:0', userdevice: '0', vdiRef: 'OpaqueRef:a' },
      { node: 'scsi0:1', userdevice: '1', vdiRef: 'OpaqueRef:b' },
    ])
  })
  it('resumes from a VDI imported before the disk moved to another datastore on the VMware side', function () {
    // the case #11054 handles, where `findPreviouslyImportedIndex` needs the disks of the VM
    const moved = { ...OTHER_BASE, datastoreUrl: '/vmfs/volumes/uuid-3' }
    const chains = { 'scsi0:0': [moved] }
    const vdis = [vdi(importedVdi({ ...OTHER_BASE, datastoreUrl: '/vmfs/volumes/uuid-1' }).other_config, 'OpaqueRef:a')]
    const vbds = [vbd('0', 'OpaqueRef:a'), CD_DRIVE]

    assert.deepEqual(findUnresumableDisks(vbds, vdis, chains, Object.values(chains).flat()), [])
  })

  it('reports a VDI marked with a disk the pass does not import', function () {
    // a delta pass completed this disk, then the VM was not reverted: the first pass of the next
    // run only imports the cold chain, which this VDI is not resumed from
    const vdis = [vdi(importedVdi(DELTA_DISK).other_config, 'OpaqueRef:a')]
    const vbds = [vbd('0', 'OpaqueRef:a'), CD_DRIVE]
    const coldChains = { 'scsi0:0': [BASE_DISK] }

    assert.deepEqual(findUnresumableDisks(vbds, vdis, coldChains, Object.values(coldChains).flat()), [
      { node: 'scsi0:0', userdevice: '0', vdiRef: 'OpaqueRef:a' },
    ])
    // the same VDI resumes the pass that imports the whole chain
    assert.deepEqual(findUnresumableDisks(vbds, vdis, { 'scsi0:0': CHAIN }, CHAIN), [])
  })
})

describe('importMarksOf', function () {
  it('copies the three marks of a VDI', function () {
    const snapshotVdi = importedVdi({ ...BASE_DISK, datastoreUrl: '/vmfs/volumes/uuid-1' })

    assert.deepEqual(importMarksOf(snapshotVdi), {
      [VDI_DATASTORE_KEY]: '/vmfs/volumes/uuid-1',
      [VDI_DISK_PATH_KEY]: BASE_DISK.diskPath,
      [VDI_LEGACY_CID_KEY]: BASE_DISK.uid,
    })
  })

  it('removes from the target a mark the VDI does not carry', function () {
    // a snapshot taken by an XO that did not store the datastore yet: the mark the delta pass wrote
    // on the VM's VDI must go, or the VDI would be told apart from its own disk
    const snapshotVdi = vdi({ [VDI_DISK_PATH_KEY]: BASE_DISK.diskPath, [VDI_LEGACY_CID_KEY]: BASE_DISK.uid })

    assert.deepEqual(importMarksOf(snapshotVdi), {
      [VDI_DATASTORE_KEY]: null,
      [VDI_DISK_PATH_KEY]: BASE_DISK.diskPath,
      [VDI_LEGACY_CID_KEY]: BASE_DISK.uid,
    })
  })
})
