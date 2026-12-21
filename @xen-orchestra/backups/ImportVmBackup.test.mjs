import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import pickBy from 'lodash/pickBy.js'

import { ImportVmBackup } from './ImportVmBackup.mjs'

const VM_UUID = 'vm-uuid'
const JOB_ID = 'job-id'
const DEFAULT_SR = 'default-sr-uuid'
const OTHER_SR = 'other-sr-uuid'
const HOST = 'host-uuid'

// two disks, each identified in the backup by the uuid of the snapshot it was taken from
const SYSTEM = { ref: 'OpaqueRef:system', uuid: 'snapshot-vdi-system', liveUuid: 'live-vdi-system' }
const DATA = { ref: 'OpaqueRef:data', uuid: 'snapshot-vdi-data', liveUuid: 'live-vdi-data' }

const metadataFilename = `/xo-vm-backups/${VM_UUID}/20250801T080832Z.json`

const vhdPath = disk => `vdis/${JOB_ID}/${disk.liveUuid}/20250801T080832Z.vhd`

function makeMetadata() {
  return {
    _filename: metadataFilename,
    jobId: JOB_ID,
    mode: 'delta',
    timestamp: 1754035712000,
    vbds: {},
    vdis: {
      // `SR` is the ref the VDI had on the pool the backup was taken from
      [SYSTEM.ref]: { uuid: SYSTEM.uuid, $snapshot_of$uuid: SYSTEM.liveUuid, name_label: 'system', SR: 'OpaqueRef:sr' },
      [DATA.ref]: { uuid: DATA.uuid, $snapshot_of$uuid: DATA.liveUuid, name_label: 'data', SR: 'OpaqueRef:sr' },
    },
    vhds: {
      [SYSTEM.ref]: vhdPath(SYSTEM),
      [DATA.ref]: vhdPath(DATA),
    },
    vifs: {},
    vm: { uuid: VM_UUID, name_label: 'a vm', tags: [] },
    vmSnapshot: { suspend_VDI: 'OpaqueRef:NULL' },
    vtpms: [],
  }
}

// mimics `RemoteAdapter#readIncrementalVmBackup`: excluded VDIs are dropped, the others get a disk
function makeAdapter(metadata) {
  return {
    _handler: {},
    readIncrementalVmBackup(_metadata, excludedVdiUuids) {
      const vdis = pickBy(metadata.vdis, vdi => !excludedVdiUuids.has(vdi.uuid))
      const disks = {}
      for (const ref of Object.keys(vdis)) {
        disks[ref] = { path: metadata.vhds[ref] }
      }
      return { disks, vbds: metadata.vbds, vdis, version: '1.0.0', vifs: {}, vm: metadata.vm, vtpms: [] }
    },
  }
}

// `unknownUuids` are refused exactly like XAPI refuses a uuid of another pool
const makeXapi = ({ unknownUuids = [] } = {}) => ({
  call(method, uuid) {
    const [type, getter] = method.split('.')
    assert.equal(getter, 'get_by_uuid')
    if (unknownUuids.includes(uuid)) {
      const error = new Error(`UUID_INVALID(${type}, ${uuid})`)
      error.code = 'UUID_INVALID'
      throw error
    }
    return `${type}_REF:${uuid}`
  },
})

function makeLiveMount() {
  const mounted = []
  return {
    mounted,
    unmounted: [],
    mountDisk(params) {
      mounted.push(params)
      return { id: `mount-${mounted.length}`, vdiUuid: `mounted-vdi-${mounted.length}` }
    },
    unmountDisk(id) {
      this.unmounted.push(id)
    },
  }
}

function makeImporter({ mapVdisSrs, unknownUuids, useDifferentialRestore = false, withoutLiveMount = false } = {}) {
  const liveMount = withoutLiveMount ? undefined : makeLiveMount()
  const metadata = makeMetadata()
  const importer = new ImportVmBackup({
    adapter: makeAdapter(metadata),
    liveMount,
    metadata,
    settings: { mapVdisSrs, useDifferentialRestore },
    srUuid: DEFAULT_SR,
    xapi: makeXapi({ unknownUuids }),
  })
  return { importer, liveMount, metadata }
}

describe('ImportVmBackup#_decorateIncrementalVmMetadata()', () => {
  it('restores every disk onto the default SR when nothing is mapped', async () => {
    const { importer } = makeImporter()

    const backup = await importer._decorateIncrementalVmMetadata()

    assert.deepEqual(Object.keys(backup.vdis), [SYSTEM.ref, DATA.ref])
    for (const vdi of Object.values(backup.vdis)) {
      assert.equal(vdi.SR, `SR_REF:${DEFAULT_SR}`)
    }
  })

  it('honors a per disk SR, in both the legacy and the current shape', async () => {
    for (const mapVdisSrs of [{ [DATA.uuid]: OTHER_SR }, { [DATA.uuid]: { type: 'restore', sr: OTHER_SR } }]) {
      const { importer } = makeImporter({ mapVdisSrs })

      const backup = await importer._decorateIncrementalVmMetadata()

      assert.equal(backup.vdis[SYSTEM.ref].SR, `SR_REF:${DEFAULT_SR}`)
      assert.equal(backup.vdis[DATA.ref].SR, `SR_REF:${OTHER_SR}`)
    }
  })

  it('leaves out an ignored disk, in both the legacy and the current shape', async () => {
    for (const mapVdisSrs of [{ [DATA.uuid]: null }, { [DATA.uuid]: { type: 'ignore' } }]) {
      const { importer } = makeImporter({ mapVdisSrs })

      const backup = await importer._decorateIncrementalVmMetadata()

      assert.deepEqual(Object.keys(backup.vdis), [SYSTEM.ref])
      assert.deepEqual(Object.keys(backup.disks), [SYSTEM.ref])
    }
  })

  describe('live mount', () => {
    const mapVdisSrs = { [DATA.uuid]: { type: 'live-mount', host: HOST } }

    it('mounts the disk instead of reading it', async () => {
      const { importer, liveMount } = makeImporter({ mapVdisSrs })

      const backup = await importer._decorateIncrementalVmMetadata()

      assert.deepEqual(liveMount.mounted, [
        {
          // not cached: read only
          cacheSrUuid: undefined,
          diskPath: `/xo-vm-backups/${VM_UUID}/${vhdPath(DATA)}`,
          hostId: HOST,
          // named after the backed up VM and disk, not after the file on the backup repository
          xapiLabels: {
            srNameLabel: '[XO live mount] a vm (20250801T080832Z)',
            vdiNameLabel: 'data',
            vdiNameDescription: 'Read-only live mount of a vm (20250801T080832Z), removed on unmount.',
          },
        },
      ])
      // no data is transferred for it
      assert.deepEqual(Object.keys(backup.disks), [SYSTEM.ref])
    })

    it('attaches the mounted VDI and gives it no SR', async () => {
      const { importer } = makeImporter({ mapVdisSrs })

      const backup = await importer._decorateIncrementalVmMetadata()

      const vdi = backup.vdis[DATA.ref]
      assert.equal(vdi.liveMountedVdiRef, 'VDI_REF:mounted-vdi-1')
      assert.equal(vdi.liveMountedReadOnly, true)
      assert.equal(vdi.SR, undefined)
      assert.equal(vdi.uuid, DATA.uuid)
      // the other disk is restored as usual
      assert.equal(backup.vdis[SYSTEM.ref].SR, `SR_REF:${DEFAULT_SR}`)
      assert.equal(backup.vdis[SYSTEM.ref].liveMountedVdiRef, undefined)
    })

    it('mounts a cached disk read/write, and says so in its names', async () => {
      const { importer, liveMount } = makeImporter({
        mapVdisSrs: { [DATA.uuid]: { type: 'live-mount', host: HOST, cacheSr: OTHER_SR } },
      })

      const backup = await importer._decorateIncrementalVmMetadata()

      const [mounted] = liveMount.mounted
      assert.equal(mounted.cacheSrUuid, OTHER_SR)
      assert.equal(mounted.xapiLabels.srNameLabel, '[XO live restore] a vm (20250801T080832Z)')
      assert.equal(backup.vdis[DATA.ref].liveMountedReadOnly, false)
    })

    it('rejects live mounts spread over several hosts', async () => {
      const { importer } = makeImporter({
        mapVdisSrs: {
          [SYSTEM.uuid]: { type: 'live-mount', host: HOST },
          [DATA.uuid]: { type: 'live-mount', host: 'another-host' },
        },
      })

      await assert.rejects(() => importer._decorateIncrementalVmMetadata(), /must use the same host/)
    })

    it('rejects a live mount when the caller cannot serve one', async () => {
      const { importer } = makeImporter({ mapVdisSrs, withoutLiveMount: true })

      await assert.rejects(() => importer._decorateIncrementalVmMetadata(), /not supported here/)
    })

    it('rejects a live mount of a disk which is not in this backup', async () => {
      const { importer, liveMount } = makeImporter({
        mapVdisSrs: { 'not-in-this-backup': { type: 'live-mount', host: HOST } },
      })

      await assert.rejects(
        () => importer._decorateIncrementalVmMetadata(),
        /cannot be live mounted, they are not in this backup: not-in-this-backup/
      )
      assert.deepEqual(liveMount.mounted, [])
    })

    it('rejects a host which is not on the pool the VM is restored to', async () => {
      const { importer, liveMount } = makeImporter({ mapVdisSrs, unknownUuids: [HOST] })

      await assert.rejects(() => importer._decorateIncrementalVmMetadata(), /does not belong to the pool/)
      // the host is resolved first, so nothing is left mounted behind
      assert.deepEqual(liveMount.mounted, [])
    })
  })

  it('still restores when a disk of `mapVdisSrs` is not in this backup', async () => {
    // a stale mapping must not break a restore which used to work
    const { importer } = makeImporter({ mapVdisSrs: { 'not-in-this-backup': OTHER_SR } })

    const backup = await importer._decorateIncrementalVmMetadata()

    assert.deepEqual(Object.keys(backup.vdis), [SYSTEM.ref, DATA.ref])
  })
})

describe('ImportVmBackup#_reuseNearestSnapshot()', () => {
  // a snapshot whose backup is the very file being restored: `_reuseNearestSnapshot` reuses it as
  // is, which is the one branch that opens no VHD chain
  function makeDifferentialImporter({ mapVdisSrs, snapshotSrUuid }) {
    const metadata = makeMetadata()
    const adapter = makeAdapter(metadata)
    adapter.listVmBackups = () => [{ vdis: metadata.vdis, vhds: metadata.vhds }]
    // reusing a snapshot as is opens nothing: any attempt to open the backup chain means the disk
    // is about to be transferred instead
    adapter._handler = {
      openFile() {
        throw new Error('would transfer the disk')
      },
    }

    const snapshots = {
      'OpaqueRef:snapshot': {
        uuid: DATA.uuid,
        type: 'user',
        snapshot_time: 1,
        $SR: { uuid: snapshotSrUuid },
      },
    }

    const xapi = {
      ...makeXapi(),
      getRecordByUuid(type, uuid) {
        assert.equal(type, 'VDI')
        return uuid === DATA.liveUuid ? { snapshots: Object.keys(snapshots) } : undefined
      },
      getRecord(type, ref) {
        assert.equal(type, 'VDI')
        return snapshots[ref]
      },
    }

    return new ImportVmBackup({
      adapter,
      metadata,
      settings: { mapVdisSrs, useDifferentialRestore: true },
      srUuid: DEFAULT_SR,
      xapi,
    })
  }

  it('reuses a snapshot sitting on the SR that disk is restored to', async () => {
    // the disk is remapped to another SR, and the snapshot is there too
    const importer = makeDifferentialImporter({
      mapVdisSrs: { [DATA.uuid]: OTHER_SR, [SYSTEM.uuid]: null },
      snapshotSrUuid: OTHER_SR,
    })

    const backup = await importer._reuseNearestSnapshot(new Set([SYSTEM.uuid]))

    assert.equal(backup.vdis[DATA.ref].baseVdi.uuid, DATA.uuid)
    assert.equal(backup.disks[DATA.ref], undefined)
  })

  it('skips a snapshot sitting on another SR', async () => {
    // the snapshot is on the default SR, but that disk is restored to another one: cloning it
    // would land on the wrong SR, so it must be transferred instead
    const importer = makeDifferentialImporter({
      mapVdisSrs: { [DATA.uuid]: OTHER_SR, [SYSTEM.uuid]: null },
      snapshotSrUuid: DEFAULT_SR,
    })

    await assert.rejects(() => importer._reuseNearestSnapshot(new Set([SYSTEM.uuid])), /would transfer the disk/)
  })
})

describe('ImportVmBackup#run() after an abort', () => {
  // a full restore whose steps `xapi` and `adapter` are controlled by the test: it reads `xva` and imports it with
  // `VM_import()`, which, as the XAPI one does, reads its input until it ends and fails when the input fails
  async function makeFullRestore({ onOpen, onSrLookup } = {}) {
    const { PassThrough } = await import('node:stream')
    const xva = new PassThrough()
    // `importing` is resolved once `VM_import()` reads the stream
    const { promise: importing, resolve: onImport } = Promise.withResolvers()
    const state = { imported: false, importing }
    const importer = new ImportVmBackup({
      adapter: {
        _handler: { _remote: {} },
        readFullVmBackup: async () => {
          await onOpen?.()
          return xva
        },
      },
      metadata: { ...makeMetadata(), mode: 'full' },
      srUuid: DEFAULT_SR,
      xapi: {
        call: async () => {
          await onSrLookup?.()
          return 'OpaqueRef:sr'
        },
        VM_import: stream =>
          new Promise((resolve, reject) => {
            state.imported = true
            onImport()
            stream.on('error', () => reject(new Error('premature close'))).resume()
          }),
      },
    })
    return { importer, state, xva }
  }

  // the outcome of `run()`, `'still running'` if it does not settle within a second
  const outcomeOf = pRun =>
    Promise.race([
      pRun.then(
        () => 'resolved',
        error => error.name
      ),
      new Promise(resolve => setTimeout(resolve, 1e3, 'still running')),
    ])

  it('stops the import of a full backup and fails with the abort', async () => {
    const { Task } = await import('@vates/task')
    const { importer, state } = await makeFullRestore()

    const vmTask = new Task({ skipSubtasksAfterAbort: true, onProgress() {} })
    const result = await vmTask
      .run(async () => {
        const pRun = importer.run()
        await state.importing
        vmTask.abort()
        return outcomeOf(pRun)
      })
      .catch(error => error.name)

    assert.equal(result, 'AbortError')
  })

  it('stops a full restore aborted before its import has started, and destroys its stream', async () => {
    const { Task } = await import('@vates/task')
    const vmTask = new Task({ skipSubtasksAfterAbort: true, onProgress() {} })
    // the abort lands during the lookup of the SR, after the transfer subtask started
    const { importer, xva } = await makeFullRestore({ onSrLookup: () => vmTask.abort() })

    const result = await vmTask.run(() => outcomeOf(importer.run())).catch(error => error.name)

    assert.equal(result, 'AbortError')
    assert.equal(xva.destroyed, true)
  })

  it('destroys the stream of a full backup when the abort lands while it is opened', async () => {
    const { Task } = await import('@vates/task')
    const vmTask = new Task({ skipSubtasksAfterAbort: true, onProgress() {} })
    // the transfer subtask is then created under an aborted task: it fails without running
    const { importer, state, xva } = await makeFullRestore({ onOpen: () => vmTask.abort() })

    const result = await vmTask.run(() => outcomeOf(importer.run())).catch(error => error.name)

    assert.equal(result, 'AbortError')
    assert.equal(state.imported, false)
    assert.equal(xva.destroyed, true, 'the stream (a file handle or an S3 request) is not left open')
  })

  it('restores a full backup outside a task, as the proxy does', async t => {
    // `golike-defer` logs the errors of the deferred functions instead of rejecting with them
    const logError = t.mock.method(console, 'error', () => {})
    const { importer, xva } = await makeFullRestore()
    importer._xapi.VM_import = async stream => {
      stream.resume()
      throw new Error('stop after the import')
    }
    xva.end()

    // the error of the import, not one of the abort handling, which has no signal to listen to
    await assert.rejects(importer.run(), { message: 'stop after the import' })
    assert.deepEqual(
      logError.mock.calls.map(call => String(call.arguments[0])),
      []
    )
  })
})

describe('ImportVmBackup#estimateRestoreSize()', () => {
  const VHD_BLOCK_SIZE = 2 * 1024 * 1024

  // only what is needed to count the blocks of a disk: no data is ever read
  function fakeDisk(blocks) {
    const indexes = new Set(blocks)
    return {
      closed: false,
      getBlockIndexes: () => [...indexes],
      getBlockIndexesCount: () => indexes.size,
      getBlockSize: () => VHD_BLOCK_SIZE,
      getVirtualSize: () => 10 * VHD_BLOCK_SIZE,
      hasBlock: index => indexes.has(index),
      isDifferencing: () => false,
      async close() {
        this.closed = true
      },
    }
  }

  // an estimate only reads: any other call to XAPI would change the destination pool
  const readOnlyXapi = (reads = {}) => ({
    call(method, ...args) {
      assert.fail(`unexpected XAPI call ${method}(${args.join(', ')})`)
    },
    ...reads,
  })

  function makeEstimator({
    blocks = {},
    mapVdisSrs,
    metadataProps,
    xapi = readOnlyXapi(),
    useDifferentialRestore,
  } = {}) {
    const metadata = { ...makeMetadata(), ...metadataProps }
    for (const vdi of Object.values(metadata.vdis)) {
      vdi.virtual_size = 10 * VHD_BLOCK_SIZE
    }
    const opened = []
    const adapter = {
      ...makeAdapter(metadata),
      readFullVmBackup() {
        assert.fail('the XVA of a full backup must not be read')
      },
      readIncrementalVmBackup(_metadata, excludedVdiUuids) {
        const vdis = pickBy(metadata.vdis, vdi => !excludedVdiUuids.has(vdi.uuid))
        const disks = {}
        for (const [ref, vdi] of Object.entries(vdis)) {
          disks[ref] = fakeDisk(blocks[vdi.uuid] ?? [])
          opened.push(disks[ref])
        }
        return { disks, vbds: metadata.vbds, vdis, version: '1.0.0', vifs: {}, vm: metadata.vm, vtpms: [] }
      },
    }
    const liveMount = makeLiveMount()
    const importer = new ImportVmBackup({
      adapter,
      liveMount,
      metadata,
      settings: { mapVdisSrs, useDifferentialRestore },
      srUuid: DEFAULT_SR,
      xapi,
    })
    return { adapter, importer, liveMount, opened }
  }

  it('is the size of the XVA for a full backup', async () => {
    const { importer } = makeEstimator({ metadataProps: { mode: 'full', size: 1234 } })

    assert.deepEqual(await importer.estimateRestoreSize(), { size: 1234, disks: {} })
  })

  it('counts the blocks of each disk of an incremental backup', async () => {
    const { importer } = makeEstimator({ blocks: { [SYSTEM.uuid]: [0, 1, 2], [DATA.uuid]: [5] } })

    assert.deepEqual(await importer.estimateRestoreSize(), {
      size: 4 * VHD_BLOCK_SIZE,
      disks: {
        [SYSTEM.uuid]: { method: 'transfer', size: 3 * VHD_BLOCK_SIZE },
        [DATA.uuid]: { method: 'transfer', size: VHD_BLOCK_SIZE },
      },
    })
  })

  it('counts nothing for an ignored disk, and does not open it', async () => {
    const { importer, opened } = makeEstimator({
      blocks: { [SYSTEM.uuid]: [0], [DATA.uuid]: [0, 1] },
      mapVdisSrs: { [DATA.uuid]: { type: 'ignore' } },
    })

    const { size, disks } = await importer.estimateRestoreSize()

    assert.equal(size, VHD_BLOCK_SIZE)
    assert.deepEqual(disks[DATA.uuid], { method: 'ignore', size: 0 })
    assert.equal(opened.length, 1)
  })

  it('counts nothing for a live mounted disk, and mounts nothing', async () => {
    const { importer, liveMount, opened } = makeEstimator({
      blocks: { [SYSTEM.uuid]: [0], [DATA.uuid]: [0, 1] },
      mapVdisSrs: { [DATA.uuid]: { type: 'live-mount', host: HOST } },
    })

    const { size, disks } = await importer.estimateRestoreSize()

    assert.equal(size, VHD_BLOCK_SIZE)
    assert.deepEqual(disks[DATA.uuid], { method: 'live-mount', size: 0 })
    assert.deepEqual(liveMount.mounted, [])
    assert.equal(opened.length, 1)
  })

  it('closes every disk it opened', async () => {
    const { importer, opened } = makeEstimator({ blocks: { [SYSTEM.uuid]: [0], [DATA.uuid]: [0] } })

    await importer.estimateRestoreSize()

    assert.equal(opened.length, 2)
    assert.ok(opened.every(disk => disk.closed))
  })

  it('closes every disk it opened when it fails', async () => {
    const { adapter, importer, opened } = makeEstimator()
    const { readIncrementalVmBackup } = adapter
    adapter.readIncrementalVmBackup = (...args) => {
      const backup = readIncrementalVmBackup(...args)
      backup.disks[DATA.ref].getBlockIndexesCount = () => {
        throw new Error('unreadable block table')
      }
      return backup
    }

    await assert.rejects(importer.estimateRestoreSize(), /unreadable block table/)
    assert.equal(opened.length, 2)
    assert.ok(opened.every(disk => disk.closed))
  })

  // a snapshot whose backup is the very file being restored is cloned as is: nothing is sent
  it('counts nothing for a disk which reuses a snapshot as is', async () => {
    const metadata = makeMetadata()
    const snapshot = { uuid: DATA.uuid, type: 'user', snapshot_time: 1, $SR: { uuid: DEFAULT_SR } }
    const { adapter, importer } = makeEstimator({
      mapVdisSrs: { [SYSTEM.uuid]: { type: 'ignore' } },
      useDifferentialRestore: true,
      xapi: readOnlyXapi({
        getRecordByUuid: (type, uuid) => (uuid === DATA.liveUuid ? { snapshots: ['OpaqueRef:snapshot'] } : undefined),
        getRecord: () => snapshot,
      }),
    })
    adapter.listVmBackups = () => [{ vdis: metadata.vdis, vhds: metadata.vhds }]
    adapter._handler = {
      openFile() {
        assert.fail('a reused snapshot must not open the backup chain')
      },
    }

    assert.deepEqual(await importer.estimateRestoreSize(), {
      size: 0,
      disks: {
        [SYSTEM.uuid]: { method: 'ignore', size: 0 },
        [DATA.uuid]: { method: 'snapshot', size: 0 },
      },
    })
  })
})
