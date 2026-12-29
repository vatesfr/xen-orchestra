import assert from 'node:assert'
import humanFormat from 'human-format'

import { asyncMapSettled } from '@xen-orchestra/async-map'
import { Task } from '@vates/task'

import { getOldEntries } from '../../_getOldEntries.mjs'
import { enableCbt } from '../../_enableCbt.mjs'
import { importIncrementalVm } from '../../_incrementalVm.mjs'

import { AbstractIncrementalWriter } from './_AbstractIncrementalWriter.mjs'
import { MixinXapiWriter } from './_MixinXapiWriter.mjs'
import { compareReplicatedVmDatetime, listReplicatedVms } from './_listReplicatedVms.mjs'
import {
  COPY_OF,
  setVmOtherConfig,
  BASE_DELTA_VDI,
  JOB_ID,
  SCHEDULE_ID,
  REPLICATED_TO_SR_UUID,
  DATETIME,
  VM_UUID,
  CONTENT_KEY,
  INCLUDE_NON_NBD_QCOW2_FIX,
  resetVmOtherConfig,
} from '../../_otherConfig.mjs'
import { formatFilenameDate } from '../../_filenameDate.mjs'
import { XapiDiskSource } from '@xen-orchestra/xapi'
import { asyncEach } from '@vates/async-each'
import { createLogger } from '@xen-orchestra/log'
import { RESOURCE_SET_KEY, VM_POWER_STATE } from '@vates/types'
import { diskHasData } from './_diskHasData.mjs'

const { debug, warn } = createLogger('xo:backups:IncrementalXapiWriter')

/**
 * The diff between a replica snapshot and its active disk could not be computed, so whether the replica can
 * be chained onto is unknown.
 *
 * The cause's message is part of the message: `serializeError` of `@vates/task` copies `cause` as is, which
 * loses it from the backup log, and `_callWriters` only reports the message in its warning.
 */
export class ReplicaDiskStateError extends Error {
  /** @type {string | undefined} the UUID of the active replica VDI, when still known */
  vdi

  /**
   * @param {string | undefined} vdiUuid
   * @param {Error} cause
   */
  constructor(vdiUuid, cause) {
    super(`can't check target replica disk state: ${cause.message}`)
    this.cause = cause
    this.vdi = vdiUuid
  }
}

export class IncrementalXapiWriter extends MixinXapiWriter(AbstractIncrementalWriter) {
  // Map of source VDI UUID (COPY_OF) → validated active VDI on the target SR.
  // Built by checkBaseVdis, consumed by #decorateVmMetadata to set baseVdi.
  #baseVdisBySourceUuid = new Map()

  /**
   * Finds VDIs on the target SR that can serve as base for the next delta transfer.
   *
   * For each entry in `baseUuidToSrcVdi`, searches the target SR for a matching snapshot
   * using CONTENT_KEY when available, then falls back to COPY_OF matching for older snapshots.
   * Entries with no matching base found on the target SR are removed from `baseUuidToSrcVdi`.
   *
   * Side-effects: populates `#baseVdisBySourceUuid`; may set `_targetVmRef`.
   *
   * @param {Map<string, string>} baseUuidToSrcVdi - Source snapshot UUID → source active VDI UUID. Mutated in place.
   * @param {Map<string, string>} contentKeys - Source snapshot UUID → CONTENT_KEY value (empty for pre-CONTENT_KEY snapshots).
   * @returns {Promise<void>}
   * @throws {ReplicaDiskStateError} when the state of a replica disk on the target SR cannot be checked
   */
  async checkBaseVdis(baseUuidToSrcVdi, contentKeys) {
    const sr = this._sr
    this.#baseVdisBySourceUuid = new Map()

    if (baseUuidToSrcVdi.size === 0) {
      // searching for the vdis is expensive
      // don't do it if there is nothing to find
      return
    }

    // look for the same snapshot
    // ensure there are no data between the snapshot and the active disk

    const snapshotCandidates = new Map()

    // skip orphan snapshots (active VDI destroyed): they can't be validated against an active disk
    const replicaSnapshots = sr.$VDIs.filter(
      vdi => vdi?.managed && vdi?.is_a_snapshot && vdi.$snapshot_of !== undefined
    )

    for (const [baseUuid, srcVdiuid] of baseUuidToSrcVdi) {
      let target

      const contentKey = contentKeys.get(baseUuid)

      if (contentKey !== undefined) {
        debug('got one content key, look for a candidate')
        target = replicaSnapshots.find(
          vdi =>
            vdi.other_config[CONTENT_KEY] === contentKey &&
            // ensure we don't replicate on ourself or any of the vdi in the source  chain
            vdi.$snapshot_of.uuid !== srcVdiuid
        )
      }

      // fall back for older snapshots
      if (target === undefined) {
        debug('content key not here or not found , look by jobid ')
        target = replicaSnapshots.find(
          vdi =>
            vdi.other_config[JOB_ID] === this._job.id &&
            vdi.other_config[VM_UUID] === this._vmUuid &&
            vdi.other_config[COPY_OF] === baseUuid
        )
      }
      if (target !== undefined) {
        // A delta is only chained onto a qcow2 base when NBD is enabled; without NBD a qcow2
        // export falls back to a full, so there is no suspect base.
        if (this._settings.preferNbd) {
          // Every copy written by fixed code carries the flag, so the marker on the most recent
          // link is enough: if it is there, this chain was already verified (or re-based) by a
          // run that had the fix, and older links need no re-check.
          const suspect = target.other_config[INCLUDE_NON_NBD_QCOW2_FIX] !== 'true'
          if (suspect) {
            const chain = this.#diskReplicaSnapshots(target)
            // probe the OLDEST link (least-masked view of the corruption — a later delta could
            // have overwritten the corrupt blocks and hidden the damage on a more recent snapshot).
            // Re-replicating a full is expensive, so only force one when it actually looks corrupt.
            let base = target
            assert.notStrictEqual(base.other_config[DATETIME], undefined)
            for (const vdi of chain) {
              const datetime = vdi.other_config[DATETIME]
              assert.notStrictEqual(datetime, undefined)
              if (datetime < base.other_config[DATETIME]) {
                base = vdi
              }
            }
            let chainable
            try {
              chainable = await this.#baseVdiHasData(base.$ref)
            } catch (error) {
              // can't read the base to decide → don't chain onto it
              warn('checkBaseVdis: error probing replicated base, forcing a full', { error, baseVdi: base.uuid })
              chainable = false
            }
            if (!chainable) {
              Task.warning('forcing a full: replicated qcow2 chain predates the non-NBD qcow2 fix and looks corrupt', {
                baseVdi: base.uuid,
              })
              // drop it so neither the snapshot nor the legacy fallback reuses it → full
              baseUuidToSrcVdi.delete(baseUuid)
              continue
            }
          }
        }
        snapshotCandidates.set(baseUuid, target)
      }
    }

    debug('checkBaseVdis, got snapshot candidates,', snapshotCandidates.size)

    if (snapshotCandidates.size > 0) {
      // reset before searching for candidates
      this.#baseVdisBySourceUuid = new Map()
      this._targetVmRef = undefined
      const { baseVdisBySourceUuid, targetVmRef } = await this.#validateSnapshotCandidates(snapshotCandidates)
      for (const [sourceUuid, vdi] of baseVdisBySourceUuid) {
        this.#baseVdisBySourceUuid.set(sourceUuid, vdi)
      }
      debug(' this.#baseVdisBySourceUuid ', this.#baseVdisBySourceUuid.size)
      if (targetVmRef !== undefined) {
        this._targetVmRef = targetVmRef
      }
    } else {
      debug('legacy fallback ( no content key ) ')
      // Legacy fallback (upgrade from pre-6.3): no target snapshots exist yet,
      // look for active (non-snapshot) VDIs with matching COPY_OF, like the old code did.
      debug('checkBaseVdis, no snapshot candidates, falling back to legacy active VDI lookup')
      const legacyVdis = sr.$VDIs.filter(vdi => {
        return vdi?.managed && !vdi?.is_a_snapshot && baseUuidToSrcVdi.has(vdi?.other_config[COPY_OF])
      })
      for (const vdi of legacyVdis) {
        const sourceUuid = vdi.other_config[COPY_OF]
        if (sourceUuid) {
          this.#baseVdisBySourceUuid.set(sourceUuid, vdi)
        }
      }
    }

    for (const uuid of baseUuidToSrcVdi.keys()) {
      if (!this.#baseVdisBySourceUuid.has(uuid)) {
        baseUuidToSrcVdi.delete(uuid)
      }
    }
  }

  // All replica snapshots of a given disk share the same active target VDI ($snapshot_of). Return
  // them (same job+vm) so the caller can inspect the whole chain: any link missing the fix marker
  // makes the chain suspect, and the oldest link (by DATETIME) is the least-masked base to probe.
  // Scoped by $snapshot_of, so history before a CR VM recreation (which resets it) is not included.
  #diskReplicaSnapshots(target) {
    const activeUuid = target.$snapshot_of?.uuid
    const snapshots = []
    for (const vdi of this._sr.$VDIs) {
      if (
        vdi?.managed &&
        vdi?.is_a_snapshot &&
        vdi.$snapshot_of?.uuid === activeUuid &&
        vdi.other_config[JOB_ID] === this._job.id &&
        vdi.other_config[VM_UUID] === this._vmUuid
      ) {
        snapshots.push(vdi)
      }
    }
    return snapshots
  }

  // Probe a replicated base VDI for the DiskLargerBlock corruption signature (block 0 valid,
  // following allocated blocks all zero). Uses an export (not NBD): block flow is guaranteed
  // to be in index order, so block 0 comes first and inspecting the first few blocks is enough.
  // Returns false only when no allocated non-zero block is found among the first ones.
  async #baseVdiHasData(vdiRef) {
    const source = new XapiDiskSource({ xapi: this._sr.$xapi, vdiRef, preferNbd: false })
    try {
      await source.init()
      return await diskHasData(source)
    } finally {
      await source.close()
    }
  }

  /**
   * 6.3+ snapshot-based validation: for each snapshot candidate, check whether
   * the active VDI has diverged from the snapshot. Returns a baseVdisBySourceUuid
   * map and, when all disks are clean, the targetVmRef to reuse.
   *
   * @param {Map<XenApiVdi['id'], import('@vates/types').XenApiVdi>} snapshotCandidates - Snapshot VDIs on the target SR to validate.
   * @returns {Promise<{ baseVdisBySourceUuid: Map<string, import('@vates/types').XenApiVdi>, targetVmRef:  import('@vates/types').XenApiVm['$ref'] | undefined }>}
   */
  async #validateSnapshotCandidates(snapshotCandidates) {
    const sr = this._sr
    const baseVdisBySourceUuid = new Map()
    let targetVmRef
    let canChainToTargetVm = true

    await asyncEach(
      snapshotCandidates.entries(),
      async ([sourceUuid, snapshot]) => {
        let diffDisk
        let activeVdi
        try {
          activeVdi = sr.$xapi.getObject(snapshot.$snapshot_of)
          const userVbds = activeVdi.$VBDs?.filter(vbd => vbd.$VM && !vbd.$VM.is_control_domain) ?? []
          if (userVbds.length !== 1) {
            canChainToTargetVm = false
            debug('checkBaseVdis, shared vbd ', { ref: snapshot.$ref, userVbds })
            // shared vdi ignore / don't chain
            return
          }
          const vm = userVbds[0].$VM

          // a running VM will fail to compute disk exports
          // also a running VM can be assumed to have changed data
          if (vm.power_state !== VM_POWER_STATE.HALTED && vm.power_state !== VM_POWER_STATE.SUSPENDED) {
            canChainToTargetVm = false
            debug('checkBaseVdis, target vm is not halted or suspended', {
              ref: snapshot.$ref,
              userVbds,
              powerState: vm.power_state,
            })
          }
          // from this disk of from another
          // skip the costly part, only do the disk chaining
          if (!canChainToTargetVm) {
            debug("Can't chain VM anyway , fast return and chain with snapshot")
            baseVdisBySourceUuid.set(sourceUuid, snapshot)
            return
          }
          diffDisk = new XapiDiskSource({
            xapi: sr.$xapi,
            vdiRef: activeVdi.$ref,
            baseRef: snapshot.$ref,
            onlyListChangedBlocks: true,
            preferNbd: this._settings.preferNbd,
          })
          await diffDisk.init()
          // XapiDiskSource falls back to a full export when the delta can't be computed (e.g. broken chain):
          // its block list is not the changes since the snapshot
          if (!diffDisk.isDifferencing()) {
            throw new Error('the export of the replica disk fell back to a full')
          }
          if (diffDisk.getBlockIndexes().length === 0) {
            debug(' NO CHANGE , source detected ? ', !!sourceUuid)
            // no block modification since the common snapshot, we can chain VM and disk
            // the disk is chained with the active to keep the chain linear
            baseVdisBySourceUuid.set(sourceUuid, activeVdi)
            // Track the target VM (the replicated VM to update on the next transfer).
            targetVmRef = vm.$ref
          } else {
            debug(' GOT CHANGE, source detected ? ', !!sourceUuid)
            baseVdisBySourceUuid.set(sourceUuid, snapshot)
            // there are changed block since the snapshot
            // we can reuse it to transfer a delta, but we will
            // create a new VM
            canChainToTargetVm = false
            debug('checkBaseVdis, data between snapshot and active disk', {
              vdiRef: snapshot.$ref,
              nbBlocks: diffDisk.getBlockIndexes().length,
            })
          }
        } catch (error) {
          // Not knowing the state of the replica disk (e.g. a broken chain or a diff computation that fails
          // on qcow2) must not silently turn into a full: the new VM would then make the existing replica
          // orphan as soon as the retention cleared its snapshots.
          // Fail this writer instead, _callWriters drops it for this run.
          throw new ReplicaDiskStateError(activeVdi?.uuid, error)
        } finally {
          await diffDisk?.close().catch(error => debug('checkBaseVdis, error closing', error))
          await sr.$xapi.VDI_disconnectFromControlDomain(snapshot.$ref)
          if (activeVdi !== undefined) {
            await sr.$xapi.VDI_disconnectFromControlDomain(activeVdi.$ref)
          }
        }
      },
      {
        concurrency: 4,
        // wait for the checks of the other disks, and their cleanup, before failing: once the job has ended, the
        // worker is disconnected from the XAPI
        stopOnError: false,
      }
    ).catch(error => {
      // the first failed check, the other failures are of the same kind
      throw error.errors?.[0] ?? error
    })

    if (!canChainToTargetVm) {
      debug('checkBaseVdis,NOT a valid vm target')
      // if at least one disk has new data, create a new VM
      // instead of updating it
      targetVmRef = undefined
    } else if (targetVmRef !== undefined) {
      debug('checkBaseVdis,got a valid vm target', targetVmRef)
    }

    debug('checkBaseVdis,base vdis found : ', baseVdisBySourceUuid.size)
    return { baseVdisBySourceUuid, targetVmRef }
  }

  prepare({ isFull }) {
    // create the task related to this export and ensure all methods are called in this context
    const task = new Task({
      properties: {
        id: this._sr.uuid,
        isFull,
        name: 'export',
        name_label: this._sr.name_label,
        type: 'SR',
      },
    })
    this._prepare = task.wrapInside(this._prepare)
    this.transfer = task.wrapInside(this.transfer)
    // `cleanup()` applies the retention once the backup has been written: an abort that arrives after the transfer
    // has already ended the task, the retention then runs in a cleanup subtask, which the abort does not stop
    let cleanupInTask
    if (this._healthCheckSr !== undefined) {
      cleanupInTask = task.wrapInside(this.cleanup)
      this.healthCheck = task.wrap(this.healthCheck)
    } else {
      cleanupInTask = task.wrap(this.cleanup)
    }
    const cleanup = this.cleanup
    this.cleanup = function () {
      return task.status === 'pending'
        ? cleanupInTask.apply(this, arguments)
        : Task.run({ properties: { name: 'destination retention' }, cleanup: true }, () =>
            cleanup.apply(this, arguments)
          )
    }

    return this._prepare(isFull)
  }

  async _prepare(isFull) {
    const settings = this._settings
    const { uuid: srUuid, $xapi: xapi } = this._sr
    const vmUuid = this._vmUuid
    const scheduleId = this._schedule.id

    const entries = listReplicatedVms(xapi, scheduleId, srUuid, vmUuid)

    // delete previous interrupted copies: #decorateVmMetadata sets DATETIME to this sentinel
    // before a transfer starts and only updates it to the real timestamp once the transfer
    // completes, so any entry still carrying it is a leftover from a transfer that never finished.
    //
    // Two cases must survive this cleanup regardless of the sentinel:
    // - checkBaseVdis (which runs before _prepare) may already have validated this run's target
    //   VM as chainable despite the sentinel (e.g. the interrupted transfer never wrote any data),
    //   in which case it must survive to be reused, not be destroyed out from under this run.
    // - an interrupted update of an existing target VM carries the sentinel on the live VM, not on
    //   a snapshot, but that VM's snapshots are still valid restore points from earlier, completed
    //   runs. Destroying it would cascade-destroy them too, so only a VM with no snapshots (a
    //   brand new, never-completed replica) is safe to destroy here.
    const interruptedEntries = entries.filter(
      e =>
        e.other_config[DATETIME] === formatFilenameDate(0) &&
        e.$ref !== this._targetVmRef &&
        (e.is_a_snapshot || e.snapshots.length === 0)
    )
    await Task.run({ properties: { name: 'cleanup interrupted entries' } }, async () => {
      await asyncMapSettled(interruptedEntries, async vm => {
        try {
          await vm.$destroy({ bypassBlockedOperation: true })
        } catch (error) {
          warn('failed to cleanup interrupted entry', { error, vmUuid: vm.uuid })
          Task.warning('failed to cleanup interrupted replication', { vmUuid: vm.uuid })
        }
      })
    })
    const allEntries = entries.filter(e => !interruptedEntries.includes(e))

    // In the snapshot-based flow a non-snapshot VM (the live target) coexists with its
    // snapshots (one per transfer). That VM must not be subject to retention — only its
    // snapshots are. Build the set of VM refs that already have snapshots in the list so
    // we can exclude them, while keeping old-style non-snapshot VMs (no snapshots).
    const vmRefsWithSnapshots = new Set(allEntries.filter(e => e.is_a_snapshot).map(e => e.snapshot_of))
    const retentionEntries = allEntries.filter(e => e.is_a_snapshot || !vmRefsWithSnapshots.has(e.$ref))
    retentionEntries.sort(compareReplicatedVmDatetime)
    this._oldEntries = getOldEntries(settings.copyRetention - 1, retentionEntries)

    if (settings.deleteFirst && !settings.skipDeleteOldEntries) {
      // we want to keep the baseVM when copying a delta
      // even if we want to keep only one after
      let mostRecentEntry
      if (this._oldEntries.length > 0 && settings.copyRetention === 1 && !isFull) {
        mostRecentEntry = this._oldEntries.pop()
      }
      await this._deleteOldEntries()
      await this._deleteOrphanVdis()
      this._oldEntries = mostRecentEntry !== undefined ? [mostRecentEntry] : []
    }
  }

  async cleanup() {
    if (!this._settings.skipDeleteOldEntries) {
      await this._deleteOldEntries()
      await this._deleteOrphanVdis()
    }
  }

  async _deleteOldEntries() {
    return asyncMapSettled(this._oldEntries, vm => vm.$destroy({ bypassBlockedOperation: true }))
  }

  // VDIs from this job/VM/SR that ended up detached from any VM, because a previous run
  // was interrupted or a storage backend refused to destroy a VDI at import time.
  // Destroying a VM only reaches the VDIs still attached to it, _deleteOldEntries never cleans them.
  async _deleteOrphanVdis() {
    const sr = this._sr
    const vmUuid = this._vmUuid
    const jobId = this._job.id

    const orphanVdis = sr.$VDIs.filter(
      vdi =>
        vdi?.managed &&
        vdi.other_config[JOB_ID] === jobId &&
        vdi.other_config[VM_UUID] === vmUuid &&
        vdi.other_config[REPLICATED_TO_SR_UUID] === sr.uuid &&
        vdi.type !== 'suspend' &&
        // a VBD or VM missing from the cache (e.g. just destroyed) keeps the VDI, next run will handle it
        vdi.$VBDs.every(vbd => vbd?.$VM?.is_control_domain === true)
    )

    await asyncEach(
      orphanVdis,
      vdi =>
        sr.$xapi
          .call('VDI.destroy', vdi.$ref)
          .catch(error => Task.warning('failed to delete orphan VDI', { vdi: vdi.uuid, error })),
      { concurrency: 5 }
    )
  }

  #decorateVmMetadata(backup, timestamp) {
    const { _warmMigration } = this._settings
    const sr = this._sr
    const vm = backup.vm
    const job = this._job
    const scheduleId = this._schedule.id

    // update other_config data as soon as possible to ensure the next job
    // will be able to detect any partial transfer and lean them
    vm.other_config[COPY_OF] = vm.uuid
    vm.other_config[JOB_ID] = job.id
    vm.other_config[SCHEDULE_ID] = scheduleId
    vm.other_config[REPLICATED_TO_SR_UUID] = sr.uuid
    vm.other_config[VM_UUID] = this._vmUuid
    // set the timestamp in the past to ensure any incomplete VM will be deleted on next run
    vm.other_config[DATETIME] = formatFilenameDate(0)

    vm.blocked_operations = {
      start: 'Start operation for this vm is blocked, clone it if you want to use it.',
      start_on: 'Start operation for this vm is blocked, clone it if you want to use it.',
    }

    if (!_warmMigration) {
      delete vm.other_config[RESOURCE_SET_KEY]
      vm.tags.push('Continuous Replication')
    }

    Object.values(backup.vdis).forEach(vdi => {
      // setVmSnapshotContentKeys sets CONTENT_KEY = the snapshot VDI's own UUID, but
      // that XenAPI write may not be visible in the xapi cache yet when exportIncrementalVm
      // reads vdi.other_config. Derive the correct value directly instead of relying on cache.
      vdi.other_config[CONTENT_KEY] = vdi.uuid
      vdi.other_config[COPY_OF] = vdi.uuid
      vdi.other_config[JOB_ID] = job.id
      vdi.other_config[SCHEDULE_ID] = scheduleId
      vdi.other_config[REPLICATED_TO_SR_UUID] = sr.uuid
      vdi.other_config[VM_UUID] = this._vmUuid

      const baseDeltaVdiUuid = vdi.other_config[BASE_DELTA_VDI]
      if (baseDeltaVdiUuid !== undefined) {
        // reuse the validated mapping built by checkBaseVdis
        vdi.baseVdi = this.#baseVdisBySourceUuid.get(baseDeltaVdiUuid)
        // BASE_DELTA_VDI is set, so the export is differencing. Without a base to clone,
        // importIncrementalVm would create a blank VDI and write only the changed blocks
        // into it, silently producing a corrupt replica: fail the job instead.
        assert.notStrictEqual(vdi.baseVdi, undefined, `no validated target base for ${baseDeltaVdiUuid}`)
      } else {
        // first replication of this disk (full, no base)
        vdi.baseVdi = undefined
      }
      // ensure the VDI are created on the target SR
      vdi.SR = sr.$ref
    })

    return backup
  }

  // a replicated disk whose CBT cannot be enabled is kept as is: the replication never fails for it
  async _enableCbtOnTarget(targetVmRef) {
    await enableCbt(this._sr.$xapi, targetVmRef, error =>
      Task.warning(`couldn't enable CBT on a replicated disk`, { error, targetVmRef })
    )
  }

  async _transfer({ timestamp, deltaExport, vm }) {
    const { _warmMigration } = this._settings
    const sr = this._sr
    const job = this._job
    const schedule = this._schedule
    const scheduleId = schedule.id
    const { uuid: srUuid, $xapi: xapi } = sr

    let targetVmRef
    await Task.run({ properties: { name: 'transfer' } }, async () => {
      targetVmRef = await importIncrementalVm(this.#decorateVmMetadata(deltaExport, timestamp), sr, {
        diskConcurrency: this._settings.diskPerVmConcurrency,
        initDisks: true,
        // the import is stopped once the backup is aborted, and the VM and VDIs it created are destroyed
        signal: Task.abortSignal,
        targetRef: this._targetVmRef,
      })
      // this also ensure the data are up to date on the snapshot
      await setVmOtherConfig(xapi, targetVmRef, {
        timestamp, // updated at the end to mark the transfer as complete
        jobId: job.id,
        scheduleId,
        vmUuid: vm.uuid,
        srUuid,
      })
      const size = Object.values(deltaExport.disks).reduce(
        (sum, disk) => sum + disk.getNbGeneratedBlock() * disk.getBlockSize(),
        0
      )
      await xapi.setField(
        'VM',
        targetVmRef,
        'name_description',
        deltaExport.vm.name_description +
          ` -- last replication: ${formatFilenameDate(timestamp)} ${humanFormat.bytes(size)} read`
      )
      // enable CBT on the replicated disks before the target snapshot: the next run can then
      // list the blocks changed on the target since this snapshot through the XAPI
      await this._enableCbtOnTarget(targetVmRef)
      // take a snapshot to ensure these data are not modified until next snapshot
      await Task.run({ properties: { name: 'target snapshot' } }, async () => {
        await xapi.VM_snapshot(targetVmRef, {
          name_label: `${vm.name_label} - ${job.name} / ${schedule.name} ${formatFilenameDate(timestamp)}`,
        })
        await resetVmOtherConfig(xapi, targetVmRef)
      })

      return {
        size,
      }
    })
    this._targetVmRef = targetVmRef
    const targetVm = await xapi.getRecord('VM', targetVmRef)

    await Promise.all([
      // warm migration does not disable HA , since the goal is to start the new VM in production
      !_warmMigration &&
        targetVm.ha_restart_priority !== '' &&
        Promise.all([targetVm.set_ha_restart_priority(''), targetVm.add_tags('HA disabled')]),
    ])
  }
}
