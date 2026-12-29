import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { dirname, join } from 'node:path'

import { formatJournalEvents, formatVmBackupAt, formatVmBackups } from './formatVmBackups.mjs'

const VM = '6ef7c0e6-1a1f-4ba1-9b1a-9a4a2ed1c001'
const REPOSITORY = 'a-repository-id'
const JOB_ID = 'c3a4f6d2-0e5c-4c2b-9a5f-3d6c0b0e0002'

const FILENAME = `/xo-vm-backups/${VM}/20260811T090000Z.json`
const DELTA_FILENAME = `/xo-vm-backups/${VM}/20250801T080832Z.json`

const metadataOf = props => ({
  jobId: 'a-job-id',
  mode: 'full',
  scheduleId: 'a-schedule-id',
  size: 1,
  timestamp: Date.parse('20260811T090000Z'),
  vm: { uuid: VM, name_label: 'a VM', name_description: '', tags: [] },
  ...props,
})

// shaped like what `IncrementalRemoteWriter` writes and `readVmBackupMetadata` reads back
const metadata = metadataOf({
  _filename: DELTA_FILENAME,
  id: DELTA_FILENAME,
  jobId: JOB_ID,
  mode: 'delta',
  timestamp: 1754035712000,
  vdis: {
    'OpaqueRef:2f7a': { uuid: 'snapshot-vdi-uuid-1', name_label: 'system' },
    'OpaqueRef:9c1b': { uuid: 'snapshot-vdi-uuid-2', name_label: 'data' },
  },
  vhds: {
    'OpaqueRef:2f7a': `vdis/${JOB_ID}/live-vdi-uuid-1/20250801T080832Z.vhd`,
    'OpaqueRef:9c1b': `vdis/${JOB_ID}/live-vdi-uuid-2/20250801T080832Z.alias.vhd`,
  },
})

describe('formatVmBackupAt()', () => {
  it('names a backup after the normalized path of its metadata', () => {
    // the journal entries and the on-repository cache don't agree on the leading slash
    for (const filename of [FILENAME, FILENAME.slice(1)]) {
      assert.equal(formatVmBackupAt(metadataOf(), filename, REPOSITORY).id, FILENAME)
    }
  })

  it('derives the disk ids from the normalized path', () => {
    const metadata = metadataOf({
      vhds: { 'vdi-ref': 'vdi.vhd' },
      vdis: { 'vdi-ref': { name_label: 'a disk', uuid: 'a-vdi-uuid' } },
    })

    for (const filename of [FILENAME, FILENAME.slice(1)]) {
      assert.deepEqual(formatVmBackupAt(metadata, filename, REPOSITORY).disks, [
        {
          id: `/xo-vm-backups/${VM}/vdi.vhd`,
          isDifferencing: undefined,
          name: 'a disk',
          uuid: 'a-vdi-uuid',
          sizeOnDisk: undefined,
        },
      ])
    }
  })

  it('ignores the id the metadata may already carry', () => {
    const metadata = metadataOf({ id: 'a-stale-id', _filename: 'a-stale-filename' })
    assert.equal(formatVmBackupAt(metadata, FILENAME, REPOSITORY).id, FILENAME)
  })

  it('exposes the repository the backup was read from', () => {
    assert.equal(formatVmBackupAt(metadataOf(), FILENAME, REPOSITORY).backupRepository, REPOSITORY)
  })
})

describe('formatVmBackups()', () => {
  const [backup] = formatVmBackups({ [VM]: [metadata] }, 'backup-repository-id')[VM]

  it('exposes a disk per VHD, keyed by the uuid stored in the backup', () => {
    assert.deepEqual(
      backup.disks.map(disk => disk.uuid),
      ['snapshot-vdi-uuid-1', 'snapshot-vdi-uuid-2']
    )
  })

  // a live mounted disk is designated by this id, which `ImportVmBackup` builds on its side with
  // `join`, while the listing builds it by interpolation: a divergence would only show up at mount
  // time, as a confusing "disk does not belong to backup archive"
  it('builds a disk id equal to the path ImportVmBackup computes', () => {
    const metadataDir = dirname(metadata._filename)
    for (const disk of backup.disks) {
      const [vdiRef] = Object.entries(metadata.vdis).find(([, vdi]) => vdi.uuid === disk.uuid)
      assert.equal(disk.id, join(metadataDir, metadata.vhds[vdiRef]))
    }
  })

  it('names the backups exactly like formatVmBackupAt()', () => {
    const metadata = metadataOf({ _filename: FILENAME, id: FILENAME })

    assert.deepEqual(formatVmBackups({ [VM]: [metadata] }, REPOSITORY), {
      [VM]: [formatVmBackupAt(metadata, FILENAME, REPOSITORY)],
    })
  })
})

describe('size on disk', () => {
  const sizeOnDiskOf = metadata => {
    const { disks, sizeOnDisk } = formatVmBackupAt(metadata, FILENAME, REPOSITORY)
    return {
      // keyed by uuid: the order of the disks follows the one of `vhds`
      disks: Object.fromEntries(disks.map(disk => [disk.uuid, disk.sizeOnDisk])),
      sizeOnDisk,
    }
  }

  it('is the sum of the disks of a delta backup', () => {
    const { disks, sizeOnDisk } = sizeOnDiskOf({
      ...metadata,
      vhdsSizeOnDisk: { 'OpaqueRef:2f7a': 10, 'OpaqueRef:9c1b': 20 },
    })

    assert.deepEqual(disks, { 'snapshot-vdi-uuid-1': 10, 'snapshot-vdi-uuid-2': 20 })
    assert.equal(sizeOnDisk, 30)
  })

  // a partial sum would look exact while missing disks
  it('is unknown for a delta backup if the size of one of its disks is unknown', () => {
    const { disks, sizeOnDisk } = sizeOnDiskOf({ ...metadata, vhdsSizeOnDisk: { 'OpaqueRef:2f7a': 10 } })

    assert.deepEqual(disks, { 'snapshot-vdi-uuid-1': 10, 'snapshot-vdi-uuid-2': undefined })
    assert.equal(sizeOnDisk, undefined)
  })

  it('is unknown for a delta backup written before it was recorded', () => {
    const { disks, sizeOnDisk } = sizeOnDiskOf(metadata)

    assert.deepEqual(disks, { 'snapshot-vdi-uuid-1': undefined, 'snapshot-vdi-uuid-2': undefined })
    assert.equal(sizeOnDisk, undefined)
  })

  // a broken backup: its size is not known, and certainly not 0
  it('is unknown for a delta backup without disks', () => {
    assert.equal(sizeOnDiskOf({ ...metadata, vhds: undefined, vhdsSizeOnDisk: {} }).sizeOnDisk, undefined)
  })

  it('is the size of the XVA of a full backup', () => {
    const { disks, sizeOnDisk } = sizeOnDiskOf(metadataOf({ sizeOnDisk: 42 }))

    assert.deepEqual(disks, {})
    assert.equal(sizeOnDisk, 42)
  })

  it('is unknown for a full backup written before it was recorded', () => {
    assert.equal(sizeOnDiskOf(metadataOf()).sizeOnDisk, undefined)
  })

  it('is not the transferred size', () => {
    const formatted = formatVmBackupAt(metadataOf({ size: 100, sizeOnDisk: 42 }), FILENAME, REPOSITORY)

    assert.equal(formatted.size, 100)
    assert.equal(formatted.sizeOnDisk, 42)
  })
})

describe('transferred size', () => {
  it('forwards transferredSize', () => {
    const formatted = formatVmBackupAt(metadataOf({ size: 100, transferredSize: 42 }), FILENAME, REPOSITORY)

    assert.equal(formatted.size, 100)
    assert.equal(formatted.transferredSize, 42)
  })

  // `size` may have been rewritten by a merge: it is not a reliable transferred size
  it('is unknown for a backup written before it was recorded, even with a size', () => {
    assert.equal(formatVmBackupAt(metadataOf({ size: 100 }), FILENAME, REPOSITORY).transferredSize, undefined)
  })
})

describe('is differencing', () => {
  const isVhdDifferencingOf = metadata => {
    const { disks } = formatVmBackupAt(metadata, FILENAME, REPOSITORY)
    return Object.fromEntries(disks.map(disk => [disk.uuid, disk.isDifferencing]))
  }

  it('forwards isVhdDifferencing', () => {
    const disks = isVhdDifferencingOf({
      ...metadata,
      isVhdDifferencing: { 'OpaqueRef:2f7a': true, 'OpaqueRef:9c1b': false },
    })

    assert.deepEqual(disks, { 'snapshot-vdi-uuid-1': true, 'snapshot-vdi-uuid-2': false })
  })

  it('handles missing isVhdDifferencing', () => {
    const disks = isVhdDifferencingOf(metadata)

    assert.deepEqual(disks, { 'snapshot-vdi-uuid-1': undefined, 'snapshot-vdi-uuid-2': undefined })
  })
})

describe('formatJournalEvents()', () => {
  it('resolves the backup of the events which carry a metadata', () => {
    const metadata = metadataOf()
    const [event] = formatJournalEvents([{ event: 'add', vmUuid: VM, filename: FILENAME, metadata }], REPOSITORY)

    assert.deepEqual(event, {
      event: 'add',
      vmUuid: VM,
      filename: FILENAME,
      backup: formatVmBackupAt(metadata, FILENAME, REPOSITORY),
    })
  })

  it('passes the deletions through, without a backup', () => {
    const events = [{ event: 'del', vmUuid: VM, filename: FILENAME }]

    assert.deepEqual(formatJournalEvents(events, REPOSITORY), events)
  })
})
