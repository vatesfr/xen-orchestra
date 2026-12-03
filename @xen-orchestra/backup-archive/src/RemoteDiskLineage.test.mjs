import { test } from 'node:test'
import { strict as assert } from 'node:assert'

import tmp from 'tmp'
import * as uuid from 'uuid'
import { getHandler } from '@xen-orchestra/fs'
import { normalize } from '@xen-orchestra/fs/path'
import { pFromCallback } from 'promise-toolbox'
import { rimraf } from 'rimraf'
import { Task } from '@vates/task'
import { Constants, VhdAbstract, VhdDirectory } from 'vhd-lib'

import { VHDFOOTER, VHDHEADER } from './tests.fixtures.mjs'
// `RemoteDiskLineage` is a `.mts` module: this is the TS ESM spelling of the sibling import, which
// resolves at runtime because the `test` script runs the built `dist/` copy of this file. It must
// NOT go through `../dist/`, which would make `tsc` pull the emitted declarations back in as
// inputs (TS5055) — the `*.integ.mjs` files can only do that because tsconfig excludes them.
/* eslint-disable n/no-missing-import */
import { createMergeProgressReporter, RemoteDiskLineage } from './RemoteDiskLineage.mjs'
/* eslint-enable n/no-missing-import */

const { beforeEach, afterEach, describe } = test

let handler, tempDir, vdiDir

beforeEach(async () => {
  tempDir = await pFromCallback(cb => tmp.dir(cb))
  handler = getHandler({ url: `file://${tempDir}` })
  await handler.sync()
  // VmIncrementalBackupArchive passes a normalized path, and RemoteDiskLineage compares
  // #vdiDir against normalized paths, so the fixture has to match
  vdiDir = normalize(`xo-vm-backups/VMUUID/vdis/${uuid.v1()}/${uuid.v1()}`)
  await handler.mktree(`${vdiDir}/data`)
})

afterEach(async () => {
  await rimraf(tempDir)
  await handler.forget()
})

// Creates an aliased VHD directory in `vdiDir`, chained onto `parent` when given.
async function generateDisk(name, { parent } = {}) {
  const aliasPath = `${vdiDir}/${name}.alias.vhd`
  const dataPath = `${vdiDir}/data/${name}.vhd`

  await handler.mkdir(dataPath)
  const vhd = new VhdDirectory(handler, dataPath)
  vhd.header = { ...VHDHEADER }
  vhd.footer = { ...VHDFOOTER, uuid: uuid.v1({}, Buffer.alloc(16)) }
  if (parent !== undefined) {
    vhd.header.parentUnicodeName = `${parent.name}.alias.vhd`
    vhd.header.parentUuid = parent.vhd.footer.uuid
    vhd.footer.diskType = Constants.DISK_TYPES.DIFFERENCING
  } else {
    vhd.footer.diskType = Constants.DISK_TYPES.DYNAMIC
  }
  await vhd.writeEntireBlock({ id: 0, buffer: Buffer.alloc(2 * 1024 * 1024 + 512, 1) })
  await vhd.writeBlockAllocationTable()
  await vhd.writeHeader()
  await vhd.writeFooter()
  await VhdAbstract.createAlias(handler, aliasPath, dataPath)

  return { name, aliasPath, dataPath, vhd }
}

// Plants the merge state file a previous interrupted merge would have left on `parent`.
async function writeMergeState(parent, { chain, step = 'mergeBlocks' }) {
  const statePath = `${vdiDir}/.${parent.name}.alias.vhd.merge.json`
  await handler.writeFile(
    statePath,
    JSON.stringify({
      child: { uuid: uuid.v1() },
      parent: { uuid: uuid.v1() },
      chain: chain.map(name => `${name}.alias.vhd`),
      currentBlock: 0,
      mergedDataSize: 0,
      step,
      diskSize: 0,
    })
  )
  return statePath
}

async function cleanLineage({ activeDisks = [], lineageDir = vdiDir, merge = false, onProgress, signal } = {}) {
  const warnings = []
  const infos = []
  const lineage = new RemoteDiskLineage(handler, lineageDir, {
    remove: true,
    merge,
    onProgress,
    signal,
    logInfo: (message, data) => infos.push({ message, data }),
    logWarn: (message, data) => warnings.push({ message, data }),
  })
  await lineage.init()
  for (const disk of activeDisks) {
    lineage.addActiveDiskPath(disk.aliasPath)
  }
  const result = await lineage.clean({ remove: true, merge })
  return { warnings, infos, result }
}

const exists = path => handler.list(vdiDir).then(files => files.includes(path.slice(vdiDir.length + 1)))

describe('RemoteDiskLineage.clean() interrupted merges', { concurrency: 1 }, () => {
  test('drops the merge state and the disks when no descendant is still referenced', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })
    const statePath = await writeMergeState(base, { chain: ['base', 'child'] })

    // no active disk: the whole lineage is out of retention
    const { warnings } = await cleanLineage()

    assert.equal(await exists(statePath), false, 'merge state should be deleted')
    assert.equal(await exists(base.aliasPath), false, 'base should be deleted')
    assert.equal(await exists(child.aliasPath), false, 'child should be deleted')
    assert.ok(
      warnings.some(({ message }) => message === 'merge state on a fully orphaned lineage'),
      'the dropped chain should be reported'
    )
  })

  test('refuses to resume, and keeps everything, when the chain lost a disk before its cleanup step', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })
    // `missing` was recorded in the chain but is no longer on the remote: merging base + child
    // and renaming onto the tip would silently drop its blocks
    const statePath = await writeMergeState(base, { chain: ['base', 'missing', 'child'] })

    // merge enabled: the orphan loop must not pick the refused chain up and merge it afresh
    const { warnings, infos } = await cleanLineage({ activeDisks: [child], merge: true })

    assert.equal(
      infos.some(({ message }) => message === 'Disk chain needs merging'),
      false,
      'no merge should be scheduled for a chain that was refused'
    )
    assert.equal(await exists(statePath), true, 'merge state should be kept while a backup uses the chain')
    assert.equal(await exists(base.aliasPath), true, 'base should be kept')
    assert.equal(await exists(child.aliasPath), true, 'child should be kept')

    const warning = warnings.find(
      ({ message }) => message === 'merge chain lost disks before its cleanup step, refusing to resume'
    )
    assert.notEqual(warning, undefined, 'the incomplete chain should be reported')
    assert.deepEqual(warning.data.missing, [`${vdiDir}/missing.alias.vhd`])
  })

  test('keeps every ancestor of a chain it refused to resume', async () => {
    // several ancestors fell out of retention after the merge was interrupted (e.g. the retention
    // was lowered): deleting any of them would leave `base`, a differencing disk, without a parent
    const ggp = await generateDisk('ggp')
    const gp = await generateDisk('gp', { parent: ggp })
    const base = await generateDisk('base', { parent: gp })
    const child = await generateDisk('child', { parent: base })
    const statePath = await writeMergeState(base, { chain: ['base', 'missing', 'child'] })

    const { warnings, infos } = await cleanLineage({ activeDisks: [child], merge: true })

    assert.ok(
      warnings.some(({ message }) => message === 'merge chain lost disks before its cleanup step, refusing to resume'),
      'the incomplete chain should be reported'
    )
    assert.equal(
      infos.some(({ message }) => message === 'Disk chain needs merging'),
      false,
      'neither the refused chain nor its ancestors should be merged'
    )
    assert.equal(await exists(ggp.aliasPath), true, 'ggp should be kept')
    assert.equal(await exists(gp.aliasPath), true, 'gp should be kept')
    assert.equal(await exists(statePath), true, 'merge state should be kept')
    assert.equal(await exists(base.aliasPath), true, 'base should be kept')
    assert.equal(await exists(child.aliasPath), true, 'child should be kept')
  })

  test('keeps every ancestor of a resumed chain, and merges them on the next run', async () => {
    const ggp = await generateDisk('ggp')
    const gp = await generateDisk('gp', { parent: ggp })
    const base = await generateDisk('base', { parent: gp })
    const child = await generateDisk('child', { parent: base })
    const statePath = await writeMergeState(base, { chain: ['base', 'child'] })

    // first run: only the interrupted merge is resumed, its ancestors are left alone
    const firstRun = await cleanLineage({ activeDisks: [child], merge: true })

    assert.ok(
      firstRun.infos.some(({ message, data }) => message === 'merging disk chain' && data.chain.length === 2),
      'the interrupted merge should be resumed'
    )
    assert.equal(await exists(statePath), false, 'merge state should be deleted once the merge completed')
    assert.equal(await exists(base.aliasPath), false, 'base should be merged into child')
    assert.equal(await exists(ggp.aliasPath), true, 'ggp should be kept')
    assert.equal(await exists(gp.aliasPath), true, 'gp should be kept')
    assert.equal(await exists(child.aliasPath), true, 'child should be kept')

    // second run: the ancestors are merged into child as a regular chain
    const secondRun = await cleanLineage({ activeDisks: [child], merge: true })

    assert.deepEqual(
      secondRun.warnings.filter(({ message }) => message === 'disk broken: parent missing or broken'),
      [],
      'child should still have its parents'
    )
    assert.ok(
      secondRun.infos.some(({ message, data }) => message === 'merging disk chain' && data.chain.length === 3),
      'ggp and gp should be merged into child'
    )
    assert.equal(await exists(ggp.aliasPath), false, 'ggp should be merged into child')
    assert.equal(await exists(gp.aliasPath), false, 'gp should be merged into child')
    assert.equal(await exists(child.aliasPath), true, 'child should be kept')
  })

  test('drops an unmergeable chain, state and disks, once nothing uses it', async () => {
    const base = await generateDisk('base')
    const missing = await generateDisk('missing', { parent: base })
    const child = await generateDisk('child', { parent: missing })
    const statePath = await writeMergeState(base, { chain: ['base', 'missing', 'child'] })
    // the intermediate disk vanished mid-merge: child is now broken, so its backup is incomplete
    // and never declares it active
    await handler.unlink(missing.aliasPath)
    await handler.rmtree(missing.dataPath)

    const { warnings, infos } = await cleanLineage({ merge: true })

    assert.equal(
      infos.some(({ message }) => message === 'Disk chain needs merging'),
      false,
      'an unmergeable chain should not be merged'
    )
    assert.equal(await exists(statePath), false, 'merge state should be deleted')
    assert.equal(await exists(base.aliasPath), false, 'base should be deleted')
    assert.equal(await exists(child.aliasPath), false, 'child should be deleted')
    assert.ok(
      warnings.some(({ message }) => message === 'unmergeable merge chain on a fully orphaned lineage'),
      'the dropped chain should be reported'
    )
  })

  test('drops a merge state whose chain no longer has two disks to merge, during cleanup', async () => {
    const base = await generateDisk('base')
    // the cleanup step unlinks the children as it goes, so a gap there is expected
    const statePath = await writeMergeState(base, { chain: ['base', 'alreadyUnlinked'], step: 'cleanup' })

    const { warnings } = await cleanLineage({ activeDisks: [base] })

    assert.equal(await exists(statePath), false, 'merge state should be deleted')
    assert.equal(await exists(base.aliasPath), true, 'the active disk should be kept')
    assert.ok(
      warnings.some(({ message }) => message === 'merge state without a resumable chain'),
      'the unresumable state should be reported'
    )
  })

  test('keeps a resumable merge state and its disks', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })
    const statePath = await writeMergeState(base, { chain: ['base', 'child'] })

    const { warnings } = await cleanLineage({ activeDisks: [child] })

    assert.equal(await exists(statePath), true, 'merge state should be kept')
    assert.equal(await exists(base.aliasPath), true, 'base should be kept')
    assert.equal(await exists(child.aliasPath), true, 'child should be kept')
    assert.deepEqual(warnings, [], 'a resumable merge should not warn')
  })

  test('behaves the same when built with a non-normalized VDI directory', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })
    const statePath = await writeMergeState(base, { chain: ['base', 'child'] })

    // the constructor must normalize: otherwise #cleanOrphanDataFiles fails to exclude the VDI
    // directory from the data directories it sweeps and deletes every unclaimed file in it,
    // starting with the merge state
    const { warnings } = await cleanLineage({ activeDisks: [child], lineageDir: vdiDir.replace(/^\//, '') })

    assert.equal(await exists(statePath), true, 'merge state should be kept')
    assert.equal(await exists(base.aliasPath), true, 'base should be kept')
    assert.equal(await exists(child.aliasPath), true, 'child should be kept')
    assert.deepEqual(warnings, [], 'nothing should be reported as orphaned')
  })
})

describe('RemoteDiskLineage.clean() with a signal', { concurrency: 1 }, () => {
  test('resolves with its merges left once the signal is aborted, and removes and merges nothing', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })
    const unused = await generateDisk('unused')
    // the state of a merge whose parent disk is gone, which a clean removes
    const orphanStatePath = await writeMergeState({ name: 'missing' }, { chain: ['missing', 'child'] })
    const controller = new AbortController()
    controller.abort()

    const { result } = await cleanLineage({ activeDisks: [child], merge: true, signal: controller.signal })

    assert.deepEqual(result.mergesLeft, [normalize(child.aliasPath)])
    assert.equal(result.mergedSizes.size, 0)
    assert.deepEqual(result.removedFiles, [], 'no removal has started')
    assert.equal(await exists(base.aliasPath), true, 'the merge has not started')
    assert.equal(await exists(unused.aliasPath), true, 'the removal has not started')
    assert.equal(await exists(orphanStatePath), true, 'the merge state is not removed either')
  })

  test('leaves its merges to the next clean when its merge task is created after an abort', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })
    // the clean before the transfer of an aborted backup: its merge task is ended as soon as it is created
    const vmTask = new Task({ skipSubtasksAfterAbort: true, onProgress() {} })

    const { result } = await vmTask.run(() => {
      vmTask.abort()
      return cleanLineage({ activeDisks: [child], merge: true, signal: new AbortController().signal })
    })

    assert.deepEqual(result.mergesLeft, [normalize(child.aliasPath)])
    assert.equal(result.mergedSizes.size, 0)
    assert.equal(await exists(base.aliasPath), true, 'the merge has not started')
  })

  test('resolves with the merge completed and the merge left when the signal is aborted during a merge', async () => {
    const chains = []
    for (const i of [1, 2]) {
      const base = await generateDisk(`base${i}`)
      chains.push({ base, child: await generateDisk(`child${i}`, { parent: base }) })
    }
    // aborts the signal when the first merge starts its final step, which is not stopped: that merge completes, the
    // other one does not start
    const controller = new AbortController()
    const writeFile = handler.writeFile.bind(handler)
    handler.writeFile = async (path, data, ...args) => {
      if (String(path).endsWith('.merge.json') && JSON.parse(data).step === 'cleanup') {
        controller.abort()
      }
      return writeFile(path, data, ...args)
    }

    const { result } = await cleanLineage({
      activeDisks: chains.map(({ child }) => child),
      merge: true,
      signal: controller.signal,
    })

    assert.equal(controller.signal.aborted, true)
    assert.equal(result.mergedSizes.size, 1, 'the merge running completes')
    assert.equal(result.mergesLeft.length, 1, 'the other one does not start')
    assert.deepEqual(
      [...result.mergedSizes.keys(), ...result.mergesLeft].sort(),
      chains.map(({ child }) => normalize(child.aliasPath)).sort()
    )
  })
})

describe('RemoteDiskLineage.clean() progress of the merges', { concurrency: 1 }, () => {
  // runs `fn` in a task, as a backup does, and returns the values of the `progress` property of the `merge` task
  async function mergeProgress(fn) {
    const events = []
    await new Task({ onProgress: event => events.push(event) }).run(fn)
    const { id } = events.find(event => event.type === 'start' && event.properties?.name === 'merge')
    return events
      .filter(event => event.type === 'property' && event.id === id && event.name === 'progress')
      .map(event => event.value)
  }

  test('sets the progress of the merge task when the percentage of the blocks merged changes', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })

    const progress = await mergeProgress(() => cleanLineage({ activeDisks: [child], merge: true }))

    assert.deepEqual(progress, [0, 100])
  })

  test('sets the progress again after 30 seconds without a change', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })
    // each write of the state during the blocks takes 30 seconds: the last one comes between the last block and the
    // final report of the merge
    const writeFile = handler.writeFile.bind(handler)
    handler.writeFile = async (path, data, ...args) => {
      if (String(path).endsWith('.merge.json') && JSON.parse(data).step === 'mergeBlocks') {
        t.mock.timers.tick(30e3)
      }
      return writeFile(path, data, ...args)
    }

    const progress = await mergeProgress(() => cleanLineage({ activeDisks: [child], merge: true }))

    assert.deepEqual(progress, [0, 100, 100])
  })

  test('still calls the onProgress option', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })
    const calls = []

    await mergeProgress(() =>
      cleanLineage({ activeDisks: [child], merge: true, onProgress: progress => calls.push(progress) })
    )

    assert.deepEqual(calls.at(-1), { total: 1, done: 1 })
  })

  test('sets nothing once the merge task has ended, as when another merge of the task failed', async () => {
    const task = new Task({ onProgress: () => {} })
    await task.run(() => {})

    // the task rejects any event once ended
    assert.doesNotThrow(() => createMergeProgressReporter(task)({ total: 2, done: 1 }))
  })

  test('sets nothing outside a task', async () => {
    const base = await generateDisk('base')
    const child = await generateDisk('child', { parent: base })

    const { result } = await cleanLineage({ activeDisks: [child], merge: true })

    assert.deepEqual([...result.mergedSizes.keys()], [normalize(child.aliasPath)])
  })
})
