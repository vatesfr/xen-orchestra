import { asyncEach } from '@vates/async-each'
import { pRetry, timeout } from 'promise-toolbox'
import { createLogger } from '@xen-orchestra/log'
import { decorateObject } from '@vates/decorate-with'
import { defer as deferrable } from 'golike-defer'
import { incorrectState } from 'xo-common/api-errors.js'
import { isHostRunning, isVmHvm, isVmRunning } from '../utils.mjs'
import { rpuCheck } from '../../_rpuPrecheck.mjs'
import { getInvalidHvmSerial } from '../../_hvmSerial.mjs'
import { isRpuHostAwaitingReboot, noopRpuRecorder, noRpuResume, restoreRpuSetting } from '../../_rpuRecovery.mjs'
import { parseDateTime } from '@xen-orchestra/xapi'
import { Task } from '@xen-orchestra/mixins/Tasks.mjs'
import filter from 'lodash/filter.js'

const log = createLogger('xo:xapi')

const PATH_DB_DUMP = '/pool/xmldbdump'

// XAPI error codes identifying VMs that can never be evacuated because they use
// a host-bound device (PCI passthrough, vGPU, SR-IOV VIF): these VMs can only
// be handled by shutting them down before their host reboots and starting them
// again on it afterwards
const PINNED_VM_ERROR_CODES = new Set(['VM_HAS_PCI_ATTACHED', 'VM_HAS_VGPU', 'VM_HAS_SRIOV_VIF'])

// pinned VMs are shut down in parallel to keep the host's downtime short, but
// started back more conservatively to avoid a boot storm on a host which has
// just rebooted
const PINNED_VM_SHUTDOWN_CONCURRENCY = 8
const PINNED_VM_START_CONCURRENCY = 2

// how long to wait for the VM operations which prevent a host evacuation to
// finish, up to 10 minutes
const EVACUATION_PRECONDITION_RETRY_DELAY = 10e3
const EVACUATION_PRECONDITION_TRIES = 60

// XAPI gives the reasons a host cannot be evacuated as a single parameter:
// one `code,param,...` per VM, joined by `|`
const isOnlyBlockedByRunningOperations = error =>
  error.code === 'CANNOT_EVACUATE_HOST' &&
  typeof error.params?.[0] === 'string' &&
  error.params[0].split('|').every(reason => reason.split(',')[0] === 'OTHER_OPERATION_IN_PROGRESS')

const setProgress = (task, progress) => task.set('progress', Math.round(progress))

const methods = {
  exportPoolMetadata({ signal } = {}) {
    return this.getResource(signal, PATH_DB_DUMP, {
      task: this.task_create('Export pool metadata'),
    }).then(response => response.body)
  },

  // Restore the XAPI database from an XML backup
  //
  // See https://github.com/xapi-project/xen-api/blob/405b02e72f1ccc4f4b456fd52db30876faddcdd8/ocaml/xapi/pool_db_backup.ml#L170-L205
  importPoolMetadata(stream, force = false, { signal } = {}) {
    return this.putResource(signal, stream, PATH_DB_DUMP, {
      query: {
        dry_run: String(!force),
      },
      task: this.task_create('Import pool metadata'),
    })
  },

  // `resume` continues a previous attempt of the same run, see `planRpuResume`
  async rollingPoolReboot(
    $defer,
    parentTask,
    {
      // the signal of the task the user aborts, captured while it is current:
      // the subtasks created later miss an abort which landed before them
      abortSignal = Task.abortSignal,
      // called with each host once it is back from its reboot, before the next
      // one is evacuated
      afterHostIsBack,
      beforeEvacuateVms,
      beforeRebootHost,
      ignoreHost,
      rebootFirst,
      shutdownPinnedVms = false,
      recorder = noopRpuRecorder,
      resume = noRpuResume,
    } = {}
  ) {
    // nothing has been changed yet
    abortSignal?.throwIfAborted()

    // migrating the VMs back to their host doubles the migrations of the run: a
    // pool can opt out of that phase by setting this key to `false`
    const migrateVmsBack = this.pool.other_config['xo:rpuMigrateVmsBack'] !== 'false'

    // checked before anything is changed: such a VM crashes when it is
    // migrated to an updated host
    this._assertNoInvalidHvmSerial()

    // a host done by a previous attempt is neither evacuated nor rebooted
    // again, but its VMs still have to come back to it
    const isDone = host => resume.doneHostIds.has(host.uuid)
    const skipHost = host => isDone(host) || (ignoreHost?.(host) ?? false)
    const skipMigrateBack = host => !isDone(host) && (ignoreHost?.(host) ?? false)

    // a setting a previous attempt disabled stays disabled until the end of
    // this one, a setting disabled before the run is not in the record
    const { changedByRun = {} } = resume

    const haEnabled = this.pool.ha_enabled
    const ha = haEnabled
      ? { srs: this.pool.$ha_statefiles.map(vdi => vdi.$SR.uuid), configuration: this.pool.ha_configuration }
      : changedByRun.ha
    // registered before disabling it, which may fail after the change. HA
    // recorded without its heartbeat SRs is left to the operator
    if (ha?.srs !== undefined) {
      $defer(() => this._restoreRpuHa(recorder, ha))
    }
    if (haEnabled) {
      await recorder.settingChangedByRun('ha', ha)
      await this.call('pool.disable_ha')
    }

    const autoPowerOn = this.pool.other_config.auto_poweron === 'true'
    // registered before disabling it, which may fail after the change
    if (autoPowerOn || changedByRun.autoPowerOn) {
      $defer(() => this._restoreRpuAutoPowerOn(recorder))
    }
    if (autoPowerOn) {
      log.info(`temporarily disabling auto power on during the rolling reboot of pool ${this.pool.uuid}`)
      await recorder.settingChangedByRun('autoPowerOn')
      await this.pool.update_other_config('auto_poweron', 'false')
    }

    const hosts = filter(this.objects.all, { $type: 'host' })
    // same order as the previous attempt, the hosts it did not know last
    const rank = new Map(resume.hostOrder.map((hostId, i) => [hostId, i]))
    hosts.sort((a, b) => (rank.get(a.uuid) ?? hosts.length) - (rank.get(b.uuid) ?? hosts.length))

    {
      const deadHost = hosts.find(_ => !isHostRunning(_))
      if (deadHost !== undefined) {
        // reflect the interface of an XO host object
        throw incorrectState({
          actual: 'Halted',
          expected: 'Running',
          object: deadHost.$id,
          property: 'power_state',
        })
      }
    }

    // when shutdownPinnedVms is enabled, pinned VMs will be shut down before
    // their host reboots and started again on it afterwards, otherwise their
    // UUIDs are collected to raise a single actionable error covering the
    // whole pool, any other evacuation blocker aborts the run
    //
    // this check requires HA to be already disabled: with HA enabled, XAPI
    // reports every non-protected VM as an evacuation blocker
    //
    // once a previous attempt started handling the hosts, one it disabled
    // makes the pool look short of memory: only the pinned VMs are collected
    // here, the full precondition is checked right before each evacuation
    const unhandledPinnedVmUuids = []
    await Promise.all(
      hosts
        .filter(host => !skipHost(host))
        .map(async host => {
          const blockedVms = await host.$call('get_vms_which_prevent_evacuation')
          const vmRefs = Object.keys(blockedVms)
          if (vmRefs.length === 0) {
            return
          }

          const canHandleAllBlockers = Object.values(blockedVms).every(([errorCode]) =>
            PINNED_VM_ERROR_CODES.has(errorCode)
          )
          if (!canHandleAllBlockers && !resume.hostsStarted) {
            // let XAPI raise its canonical CANNOT_EVACUATE_HOST error
            return host.$call('assert_can_evacuate')
          }

          if (!shutdownPinnedVms) {
            unhandledPinnedVmUuids.push(
              ...vmRefs
                .filter(vmRef => PINNED_VM_ERROR_CODES.has(blockedVms[vmRef][0]))
                .map(vmRef => this.getObject(vmRef).uuid)
            )
          }
        })
    )
    if (unhandledPinnedVmUuids.length > 0) {
      // the run can proceed if the caller consents to shut these VMs down
      // during their host's reboot, by enabling shutdownPinnedVms
      throw incorrectState({
        actual: unhandledPinnedVmUuids,
        expected: [],
        object: this.pool.uuid,
        property: 'pinnedVms',
      })
    }

    // VMs shut down for their host's reboot and not started again yet: if the
    // run aborts, leave them running rather than halted
    const haltedPinnedVms = new Map() // VM ref -> host ref
    // including the ones the previous attempt did not start again
    for (const [vmId, hostId] of Object.entries(resume.haltedPinnedVms)) {
      const vm = this.getObject(vmId, undefined)
      const host = this.getObject(hostId, undefined)
      if (vm?.power_state === 'Halted' && host !== undefined) {
        haltedPinnedVms.set(vm.$ref, host.$ref)
      }
    }
    $defer(() => this._startRpuHaltedPinnedVms(haltedPinnedVms, recorder))

    // Steps in the RPR : Evacuate hosts, reboot hosts, and potentially migrate VMs back, updateHosts (beforeEvacuateVms and beforeRebootHost) and afterHostIsBack
    const nSteps =
      2 +
      Number(migrateVmsBack) +
      Number(beforeEvacuateVms !== undefined) +
      Number(beforeRebootHost !== undefined) +
      Number(afterHostIsBack !== undefined)

    const progressStep = 100 / nSteps
    const progressStepPerHost = progressStep / hosts.length
    let rprProgress = 0

    // the settings above are restored like on any failure, and no host has
    // been touched yet
    abortSignal?.throwIfAborted()

    if (beforeEvacuateVms) {
      await beforeEvacuateVms()
      rprProgress += progressStep
      setProgress(parentTask, rprProgress)
    }
    // Remember on which hosts the running VMs are: to migrate them back after
    // the reboots, and for the recovery record (not reconstructible once the
    // evacuations have started)
    const vmHomeById = {}
    for (const vm of filter(this.objects.all, { $type: 'VM', power_state: 'Running', is_control_domain: false })) {
      const hostId = vm.$resident_on?.$id

      if (hostId === undefined) {
        throw new Error('Could not find host of all running VMs')
      }

      vmHomeById[vm.uuid] = hostId
    }
    // on resume, the VMs go back where they were before the first attempt, the
    // current placement only covers the VMs unknown to the record
    Object.assign(vmHomeById, resume.vmHomeById)
    const vmIdsByHost = {}
    for (const [vmId, hostId] of Object.entries(vmHomeById)) {
      // the pinned VMs a previous attempt left halted are started on their
      // host once the run is over
      if (!haltedPinnedVms.has(this.getObject(vmId, undefined)?.$ref)) {
        ;(vmIdsByHost[hostId] ??= []).push(vmId)
      }
    }

    if (!hosts.some(host => host.$ref === this.pool.master)) {
      throw new Error('Could not find pool master')
    }
    // the hosts to reboot first, then the master to restart it first, then the
    // others. A stable sort, unlike swapping the master with the first host,
    // keeps within each group the order above, so a resume does not change it
    const priority = host => (rebootFirst?.(host) ? 0 : 2) + (host.$ref === this.pool.master ? 0 : 1)
    hosts.sort((a, b) => priority(a) - priority(b))

    // last write before the first host is handled: the host order and the VM
    // placement are the biggest part of the record, written once
    recorder.setPlan({ hostOrder: hosts.map(host => host.uuid), vmHomeById })

    // Restart all the hosts one by one
    const restartSubtask = new Task({ properties: { name: `Restarting hosts`, progress: 0 } })
    await restartSubtask.run(async () => {
      const nStepsSubtask = 2 + Number(beforeRebootHost !== undefined) + Number(afterHostIsBack !== undefined)
      const subtaskProgressStep = 100 / (nStepsSubtask * hosts.length)
      let subtaskProgress = 0

      for (const host of hosts) {
        const hostId = host.uuid
        const hostName = host.name_label

        if (!skipHost(host)) {
          // the one point where stopping is free: the previous host is back up
          // and nothing has been done to this one yet. Not checked once a host
          // is on its way down, there is no un-rebooting it
          abortSignal?.throwIfAborted()

          // live values right before the run touches the host, `hosts` is a
          // snapshot from the start of the run: after a crash, comparing
          // agent_start_time to the current value tells whether this host
          // actually rebooted, and `enabled` tells whether the run disabled it
          const { enabled, other_config } = this.getObject(hostId)
          recorder.hostStarting(hostId, other_config.agent_start_time, enabled)
          await Task.run({ properties: { name: `Restarting host ${hostId}`, hostId, hostName } }, async () => {
            // This is an old metrics reference from before the pool master restart.
            // The references don't seem to change but it's not guaranteed.
            const metricsRef = host.metrics

            await this.barrier(metricsRef)
            await this._waitObjectState(metricsRef, metrics => metrics.live)

            const getServerTime = async () => parseDateTime(await this.call('host.get_servertime', host.$ref)) * 1e3

            // covers everything up to the host being clear: pinned VM shutdown,
            // evacuation precondition and the evacuation itself
            recorder.stepRunning(hostId, 'evacuate')

            // a VM may have been started or changed since the initial check:
            // checked before the pinned VMs are shut down for nothing
            this._assertNoInvalidHvmSerial()

            let pinnedVmRefs = []
            if (shutdownPinnedVms) {
              // fresh query instead of reusing the initial check: the pool
              // state may have changed while handling the previous hosts
              const blockedVms = await host.$call('get_vms_which_prevent_evacuation')
              pinnedVmRefs = Object.entries(blockedVms)
                .filter(([, [errorCode]]) => PINNED_VM_ERROR_CODES.has(errorCode))
                .map(([vmRef]) => vmRef)

              if (pinnedVmRefs.length > 0) {
                await Task.run({ properties: { name: `Shut down pinned VMs`, hostId, hostName } }, async () => {
                  await asyncEach(
                    pinnedVmRefs,
                    async vmRef => {
                      const { uuid: vmId, name_label: vmName } = this.getObject(vmRef)
                      // strict write: the record must know about this VM before
                      // it goes down, or a crash would leave it halted with
                      // nothing to restart it
                      await recorder.recordHaltedPinnedVm(vmId, hostId)
                      await Task.run(
                        { properties: { name: `Shutting down VM ${vmId}`, hostId, hostName, vmId, vmName } },
                        async () => {
                          try {
                            // a guest may ignore the shutdown request: cancel it and force the shutdown
                            // instead of blocking the whole run, the user consented to these VMs going down
                            await timeout.call(this.callAsync('VM.clean_shutdown', vmRef), this._vmShutdownTimeout)
                          } catch (error) {
                            log.warn('clean shutdown of a pinned VM failed, forcing it', { vmId, error })
                            await this.callAsync('VM.hard_shutdown', vmRef)
                          }
                        }
                      )
                      haltedPinnedVms.set(vmRef, host.$ref)
                    },
                    { concurrency: PINNED_VM_SHUTDOWN_CONCURRENCY, stopOnError: true }
                  )
                })
              }
            }

            // the pool state may have changed since the initial check, e.g. while evacuating the previous hosts
            //
            // a VM operation still running on the host only delays the evacuation: wait for it
            await Task.run({ properties: { name: `Check evacuation precondition`, hostId, hostName } }, async () => {
              // the evacuation of an interrupted attempt keeps running in XAPI, with no time limit
              //
              // XAPI counts its migrating VMs on both hosts: until it ends, the
              // check may report a lack of memory instead of running operations
              //
              // xo-server replaces a lost connection with a new Xapi: this one
              // gets no more events, so stop waiting when it disconnects
              let waiting = true
              try {
                await Promise.race([
                  this._waitObjectState(hostId, host => !Object.values(host.current_operations).includes('evacuate')),
                  this.disconnected.then(() => {
                    if (waiting) {
                      throw new Error(
                        `the connection to the pool was lost while waiting for the evacuation of host ${hostId} to end`
                      )
                    }
                  }),
                ])
              } finally {
                waiting = false
              }

              try {
                await pRetry(() => host.$call('assert_can_evacuate'), {
                  delay: EVACUATION_PRECONDITION_RETRY_DELAY,
                  tries: EVACUATION_PRECONDITION_TRIES,
                  when: isOnlyBlockedByRunningOperations,
                })
              } catch (error) {
                if (isOnlyBlockedByRunningOperations(error)) {
                  throw new Error(
                    `the operations running on the VMs of host ${hostId} did not finish within ${
                      (EVACUATION_PRECONDITION_RETRY_DELAY * EVACUATION_PRECONDITION_TRIES) / 60e3
                    } minutes, the host cannot be evacuated`,
                    { cause: error }
                  )
                }
                throw error
              }
            })

            // again, the wait above may have been long
            this._assertNoInvalidHvmSerial()
            await Task.run({ properties: { name: `Evacuate`, hostId, hostName } }, async () => {
              await this.clearHost(host)
            })
            recorder.stepObserved(hostId, 'evacuate')
            rprProgress += progressStepPerHost
            setProgress(parentTask, rprProgress)
            subtaskProgress += subtaskProgressStep
            setProgress(restartSubtask, subtaskProgress)

            if (beforeRebootHost) {
              await beforeRebootHost(host)
              rprProgress += progressStepPerHost
              setProgress(parentTask, rprProgress)
              subtaskProgress += subtaskProgressStep
              setProgress(restartSubtask, subtaskProgress)
            }

            const rebootTime = await getServerTime()
            recorder.stepRunning(hostId, 'reboot')
            await Task.run({ properties: { name: `Restart`, hostId, hostName } }, async () => {
              await this.callAsync('host.reboot', host.$ref)
            })

            const waitingHostSubtask = new Task({
              properties: { name: `Waiting for host to be up`, objectId: hostId, hostId, hostName, progress: 0 },
            })
            await waitingHostSubtask.run(async () => {
              await timeout.call(
                (async () => {
                  await Task.run(
                    {
                      properties: {
                        name: 'Waiting for host to be enabled and agent to be up',
                        objectId: hostId,
                        hostId,
                        hostName,
                      },
                    },
                    async () => {
                      await this._waitObjectState(
                        hostId,
                        host => host.enabled && rebootTime < host.other_config.agent_start_time * 1e3
                      )
                    }
                  )

                  setProgress(waitingHostSubtask, 50)
                  await Task.run(
                    {
                      properties: { name: 'Waiting for host metrics to be live', objectId: hostId, hostId, hostName },
                    },
                    async () => {
                      await this._waitObjectState(metricsRef, metrics => metrics.live)
                    }
                  )
                  setProgress(waitingHostSubtask, 100)
                })(),
                this._restartHostTimeout,
                new Error(`Host ${hostId} took too long to restart`)
              )
            })
            // both observed at once: the wait above checks agent_start_time
            // (actual reboot) and host.enabled together
            recorder.stepObserved(hostId, 'reboot')
            recorder.stepObserved(hostId, 'enable')

            if (pinnedVmRefs.length > 0) {
              await Task.run({ properties: { name: `Restart pinned VMs`, hostId, hostName } }, async () => {
                // stopOnError: still try to start every pinned VM of this host before failing the run
                await asyncEach(
                  pinnedVmRefs,
                  async vmRef => {
                    const { uuid: vmId, name_label: vmName } = this.getObject(vmRef)
                    await Task.run(
                      {
                        properties: { name: `Restarting VM ${vmId} on host ${hostId}`, hostId, hostName, vmId, vmName },
                      },
                      () => this.callAsync('VM.start_on', vmRef, host.$ref, false, false)
                    )
                    haltedPinnedVms.delete(vmRef)
                    recorder.forgetHaltedPinnedVm(vmId)
                  },
                  { concurrency: PINNED_VM_START_CONCURRENCY, stopOnError: false }
                )
              })
            }

            // after the pinned VMs: they do not stay halted for the time of
            // the hook
            if (afterHostIsBack) {
              await afterHostIsBack(host)
              rprProgress += progressStepPerHost
              setProgress(parentTask, rprProgress)
              subtaskProgress += subtaskProgressStep
              setProgress(restartSubtask, subtaskProgress)
            }
            rprProgress += progressStepPerHost
            setProgress(parentTask, rprProgress)
            subtaskProgress += subtaskProgressStep
            setProgress(restartSubtask, subtaskProgress)
          }).catch(error => {
            // single failure path for this host: mark whichever step was
            // running when it broke
            recorder.hostFailed(hostId, error)
            throw error
          })
        } else {
          // a done host keeps the steps of the attempt that handled it
          if (!isDone(host)) {
            recorder.hostSkipped(hostId)
          }
          rprProgress += progressStepPerHost * nStepsSubtask
          setProgress(parentTask, rprProgress)
          subtaskProgress += subtaskProgressStep * nStepsSubtask
          setProgress(restartSubtask, subtaskProgress)
        }
      }
    })

    if (migrateVmsBack) {
      // Handle the hosts in the reverse order of their reboot: the last rebooted
      // one is the emptiest, and serving it frees memory on the ones still to come
      hosts.reverse()

      await this._migrateVmsBack(
        hosts,
        vmIdsByHost,
        skipMigrateBack,
        () => {
          rprProgress += progressStepPerHost
          setProgress(parentTask, rprProgress)
        },
        recorder
      )
    } else {
      await Task.run({ properties: { name: `Skip migrating VMs back` } }, () => {
        log.info('migrating the VMs back is disabled on this pool', { pool: this.pool.uuid })
        for (const host of hosts) {
          recorder.stepNotNeeded(host.uuid, 'restoreVms')
        }
        // no VM is expected home anymore, whatever a previous attempt left
        recorder.setVmConflicts([])
      })
    }

    // in case task progress has not been incremented properly
    setProgress(parentTask, 100)
  },

  // What `rollingPoolReboot` checks before it touches a host, as the checks of
  // the precheck of a rolling pool update. Changes nothing
  //
  // HA is not disabled here: while it is enabled, XAPI reports every
  // non-protected VM as an evacuation blocker, the VMs which cannot migrate
  // cannot be told apart and are only informative. A pinned VM may be among
  // them under another error code: with such VMs and no VM known as pinned,
  // the pinned VMs are not checked and their check is absent
  async getRollingRebootPrecheck() {
    const hosts = filter(this.objects.all, { $type: 'host' })
    const runningHosts = hosts.filter(isHostRunning)
    const haEnabled = this.pool.ha_enabled
    const toObject = host => ({ type: 'host', id: host.uuid })

    const pinnedVms = []
    const otherVms = []
    await Promise.all(
      runningHosts.map(async host => {
        const blockedVms = await host.$call('get_vms_which_prevent_evacuation')
        for (const [vmRef, [errorCode]] of Object.entries(blockedVms)) {
          const vms = PINNED_VM_ERROR_CODES.has(errorCode) ? pinnedVms : otherVms
          vms.push({ type: 'VM', id: this.getObject(vmRef, undefined)?.uuid ?? vmRef, reason: errorCode })
        }
      })
    )

    return [
      rpuCheck('hostsRunning', 'blocking', hosts.filter(host => !isHostRunning(host)).map(toObject)),
      rpuCheck('hostsEnabled', 'info', runningHosts.filter(host => !host.enabled).map(toObject)),
      ...(haEnabled && pinnedVms.length === 0 && otherVms.length > 0
        ? []
        : [rpuCheck('pinnedVms', 'blocking', pinnedVms, 'shutdownPinnedVms')]),
      rpuCheck('vmsNotMigratable', haEnabled ? 'info' : 'blocking', otherVms),
      rpuCheck(
        'vmsInvalidHvmSerial',
        'blocking',
        this._getVmsWithInvalidHvmSerial().map(({ id, ...hvmSerial }) => ({ type: 'VM', id, hvmSerial }))
      ),
      rpuCheck('pausedHa', 'info', haEnabled ? [{ type: 'pool', id: this.pool.uuid }] : []),
    ]
  },

  /**
   * The VMs a rolling reboot would migrate and whose serial port is refused by
   * an updated host (VSA-2026-063). Only HVM VMs: the other ones have no QEMU,
   * so xenopsd never reads their `hvm_serial`
   *
   * A change of `domain_type` only applies at the next start of the VM: what it
   * runs as is in its metrics
   *
   * @returns {Array<{ id: import('@vates/types').XoVm['id'] } & import('@vates/types').InvalidHvmSerial>}
   */
  _getVmsWithInvalidHvmSerial() {
    const vms = []
    for (const vm of filter(this.objects.all, { $type: 'VM', is_control_domain: false })) {
      if (!isVmRunning(vm)) {
        continue
      }
      const currentDomainType = vm.$metrics?.current_domain_type
      const isHvm =
        currentDomainType === undefined || currentDomainType === 'unspecified'
          ? isVmHvm(vm)
          : currentDomainType === 'hvm'
      if (!isHvm) {
        continue
      }
      const hvmSerial = getInvalidHvmSerial(vm)
      if (hvmSerial !== undefined) {
        vms.push({ id: vm.uuid, ...hvmSerial })
      }
    }
    return vms
  },

  /**
   * @returns {void}
   * @throws {Error} `incorrectState` listing the VMs whose serial port an updated host refuses
   */
  _assertNoInvalidHvmSerial() {
    const vms = this._getVmsWithInvalidHvmSerial()
    if (vms.length > 0) {
      throw incorrectState({
        actual: vms,
        expected: [],
        object: this.pool.uuid,
        property: 'vmsInvalidHvmSerial',
      })
    }
  },

  // HA as the run found it: `ha` holds the uuids of its heartbeat SRs and its
  // configuration. Never throws
  _restoreRpuHa(recorder, ha) {
    return restoreRpuSetting(recorder, 'ha', () =>
      this.call(
        'pool.enable_ha',
        ha.srs.map(uuid => this.getObject(uuid).$ref),
        ha.configuration
      )
    )
  },

  // never throws
  _restoreRpuAutoPowerOn(recorder) {
    return restoreRpuSetting(recorder, 'autoPowerOn', () => this.pool.update_other_config('auto_poweron', 'true'))
  },

  // Starts the pinned VMs a run shut down and did not start again, each on its
  // host (VM ref -> host ref). Never throws, a VM which does not start stays in
  // the record
  async _startRpuHaltedPinnedVms(haltedPinnedVms, recorder) {
    for (const [vmRef, hostRef] of haltedPinnedVms) {
      try {
        await this.callAsync('VM.start_on', vmRef, hostRef, false, false)
        try {
          recorder.forgetHaltedPinnedVm(this.getObject(vmRef).uuid)
        } catch (error) {
          log.warn('could not resolve a restarted pinned VM, leaving it in the recovery record', { vmRef, error })
        }
      } catch (error) {
        log.warn('failed to restart a pinned VM shut down by a rolling pool reboot', { vmRef, error })
        Task.warning(`failed to restart a pinned VM shut down by the rolling pool update: ${error.message}`, { vmRef })
      }
    }
  },

  /**
   * Best-effort restoration of what an incomplete rolling pool update left
   * changed in the pool, through the restorations of the run itself: hosts left
   * disabled, pinned VMs left halted, VMs away from their host, auto power-on
   * and HA.
   *
   * Only restores, in the order of a run: a failure is logged, leaves its item
   * as it was and does not prevent the next restorations. Never throws.
   *
   * A host the run updated without seeing it reboot is left disabled, without
   * its VMs: it stays listed, only a resume finishes it. A host which could not
   * be enabled is left without its VMs too.
   *
   * @param {object} params
   * @param {object} params.record - Recovery record of the run
   * @param {Array<{ type: string, id: string }>} params.items - What is left unrestored, see `listUnrestoredItems`
   * @param {object} params.recorder - Recorder of `record`
   * @returns {Promise<void>}
   */
  async restoreRpuLeftovers({ record, items, recorder }) {
    const idsOf = type => items.filter(item => item.type === type).map(item => item.id)
    const attempt = async (restoration, fn) => {
      try {
        await fn()
        return true
      } catch (error) {
        log.warn('failed to restore what a rolling pool update left changed', { error, restoration })
        return false
      }
    }

    // A host updated but not rebooted stays disabled, without its VMs: back in
    // service, nothing would tell it still has to reboot. A resume finishes it.
    // Every host of the run: one an operator disabled before it is not listed
    const hostIdsAwaitingReboot = new Set(
      Object.keys(record.hosts ?? {}).filter(hostId =>
        isRpuHostAwaitingReboot(record, hostId, this.getObject(hostId, undefined)?.other_config?.boot_time)
      )
    )
    if (hostIdsAwaitingReboot.size > 0) {
      log.warn('hosts updated but not rebooted by the rolling pool update are left disabled', {
        hostIds: Array.from(hostIdsAwaitingReboot),
      })
    }

    // first: a VM only comes back to an enabled host. At once: a host still
    // booting is waited for
    // a host which could not be enabled keeps its VMs away, as one awaiting a reboot
    const hostIdsLeftOut = new Set(hostIdsAwaitingReboot)
    await Promise.all(
      idsOf('host')
        .filter(hostId => !hostIdsAwaitingReboot.has(hostId))
        .map(async hostId => {
          const enabled = await attempt(`enable host ${hostId}`, () =>
            Task.run(
              { properties: { name: 'Enabling host', hostId, hostName: this.getObject(hostId).name_label } },
              () => this._enableHostOnceBooted(hostId)
            )
          )
          if (!enabled) {
            hostIdsLeftOut.add(hostId)
          }
        })
    )

    const haltedPinnedVms = new Map() // VM ref -> host ref
    for (const vmId of idsOf('haltedPinnedVm')) {
      const vm = this.getObject(vmId, undefined)
      const hostId = record.haltedPinnedVms[vmId]
      const host = hostIdsLeftOut.has(hostId) ? undefined : this.getObject(hostId, undefined)
      if (vm !== undefined && host !== undefined) {
        haltedPinnedVms.set(vm.$ref, host.$ref)
      }
    }
    await this._startRpuHaltedPinnedVms(haltedPinnedVms, recorder)

    if (idsOf('vm').length > 0) {
      // all the VMs of the run, as a resume does: the ones already home are
      // skipped, and their VM conflicts in the record are replaced
      const vmIdsByHost = {}
      for (const [vmId, hostId] of Object.entries(record.vmHomeById)) {
        // a pinned VM which did not start is not a VM an operator stopped
        if (!hostIdsLeftOut.has(hostId) && !haltedPinnedVms.has(this.getObject(vmId, undefined)?.$ref)) {
          ;(vmIdsByHost[hostId] ??= []).push(vmId)
        }
      }
      const hosts = Object.keys(vmIdsByHost)
        .map(hostId => this.getObject(hostId, undefined))
        .filter(host => host !== undefined)
      // the steps and the last error of the record stay the ones of the run,
      // and so do the conflicts of the VMs left out of this migration
      const migratedVmIds = new Set(hosts.flatMap(host => vmIdsByHost[host.uuid]))
      const conflictsRecorder = {
        ...noopRpuRecorder,
        setVmConflicts: vmConflicts =>
          recorder.setVmConflicts([
            ...recorder.getVmConflicts().filter(({ vmId }) => !migratedVmIds.has(vmId)),
            ...vmConflicts,
          ]),
      }
      if (hosts.length > 0) {
        await attempt('migrate VMs back', () =>
          this._migrateVmsBack(hosts, vmIdsByHost, undefined, () => {}, conflictsRecorder)
        )
      }
    }

    if (idsOf('autoPowerOn').length > 0) {
      await this._restoreRpuAutoPowerOn(recorder)
    }
    // HA recorded without its heartbeat SRs is left to the operator
    const { ha } = record.changedByRun ?? {}
    if (idsOf('ha').length > 0 && ha?.srs !== undefined) {
      await this._restoreRpuHa(recorder, ha)
    }
  },

  // Bring every VM back to the host it was running on before the reboot.
  //
  // onHostDone is called once per host, whether its VMs moved or not, so that
  // the caller can advance the progress of the whole rolling operation.
  async _migrateVmsBack(hosts, vmIdsByHost, ignoreHost, onHostDone, recorder = noopRpuRecorder) {
    // VMs destroyed or no longer running since the run started
    const vmsLeftAlone = []

    // returns a report entry instead of throwing: a rejected migration is
    // queued for the retry passes below, it aborts nothing
    const migrateVmBack = async (vmId, host) => {
      const hostId = host.uuid
      const hostName = host.name_label

      // an operator may have stopped or destroyed the VM during the run: it is
      // theirs now, there is nothing to migrate back and it must not abort the
      // whole phase
      const vm = this.getObject(vmId, undefined)
      if (vm?.power_state !== 'Running') {
        vmsLeftAlone.push({ hostId, vmId, vmName: vm?.name_label, powerState: vm?.power_state })
        return
      }

      const { name_label: vmName } = vm
      try {
        await Task.run(
          { properties: { name: `Migrating VM ${vmId} back to host ${hostId}`, hostId, hostName, vmId, vmName } },
          () => {
            // a VM may have been changed since the last check. Only this VM is
            // left where it is: the other ones can still come back
            const hvmSerial = this._getVmsWithInvalidHvmSerial().find(({ id }) => id === vmId)
            if (hvmSerial !== undefined) {
              const { commands, field, value } = hvmSerial
              throw new Error(
                `an updated host refuses the hvm_serial of this VM (${value}, in ${field}), migrating it would crash it. Run \`${commands.join(' && ')}\`, then restart the VM`
              )
            }
            return this.migrateVm(vmId, this, hostId)
          }
        )
      } catch (error) {
        return { code: error.code, host, hostId, hostName, message: error.message, vmId, vmName }
      }
    }

    const migrationsSubtask = new Task({ properties: { name: `Migrate VMs back`, progress: 0 } })
    await migrationsSubtask.run(async () => {
      let done = 0
      let pendingVms = []

      // the retry passes are the last step of this task, hence the extra unit
      const hostDone = () => {
        onHostDone()
        setProgress(migrationsSubtask, (100 * ++done) / (hosts.length + 1))
      }

      for (const host of hosts) {
        const hostId = host.uuid
        const hostName = host.name_label
        if (ignoreHost && ignoreHost(host)) {
          hostDone()
          continue
        }

        const vmIds = vmIdsByHost[hostId]

        if (vmIds === undefined) {
          recorder.stepNotNeeded(hostId, 'restoreVms')
          hostDone()
          continue
        }
        recorder.stepRunning(hostId, 'restoreVms')
        const oneHostMigrationsTask = new Task({
          properties: { name: `Migrating VMs back to host ${hostId}`, hostId, hostName, progress: 0 },
        })
        await oneHostMigrationsTask.run(async () => {
          // host.$resident_VMs is outdated and returns resident VMs before the host.evacuate.
          // this.getField is used in order not to get cached data.
          const residentVmRefs = await this.getField('host', host.$ref, 'resident_VMs')
          let done = 0

          for (const vmId of vmIds) {
            if (residentVmRefs.includes(this.getObject(vmId, undefined)?.$ref)) {
              done++
              setProgress(oneHostMigrationsTask, (100 * done) / vmIds.length)
              continue
            }

            const pendingVm = await migrateVmBack(vmId, host)
            if (pendingVm !== undefined) {
              pendingVms.push(pendingVm)
            }
            done++
            setProgress(oneHostMigrationsTask, (100 * done) / vmIds.length)
          }
        })
        // optimistic: a VM still pending is only a failure once the retry
        // passes below have given up on it
        recorder.stepObserved(hostId, 'restoreVms')
        hostDone()
      }

      // a VM may have been rejected only because its host was still hosting the
      // VMs of a host handled later: retry as long as a pass moves at least one
      while (pendingVms.length > 0) {
        const failedVms = await Task.run(
          { properties: { name: `Retry migrating VMs back`, total: pendingVms.length } },
          async () => {
            const failedVms = []
            for (const { host, vmId } of pendingVms) {
              const failedVm = await migrateVmBack(vmId, host)
              if (failedVm !== undefined) {
                failedVms.push(failedVm)
              }
            }
            return failedVms
          }
        )

        if (failedVms.length === pendingVms.length) {
          break
        }
        pendingVms = failedVms
      }
      setProgress(migrationsSubtask, 100)

      if (vmsLeftAlone.length > 0) {
        migrationsSubtask.set('vmsLeftAlone', vmsLeftAlone)
        log.warn('VMs stopped or destroyed during the run were not migrated back', {
          pool: this.pool.uuid,
          vmsLeftAlone,
        })
      }

      // a VM left on another host is not worth failing the whole run: it is
      // running, only not where it started, and an operator has to move it back
      if (pendingVms.length > 0) {
        // host has no place in a task property
        const strandedVms = pendingVms.map(({ host, ...strandedVm }) => strandedVm)
        migrationsSubtask.set('strandedVms', strandedVms)
        // one failure per host, naming all its VMs: the last error of a host
        // keeps only the last one recorded
        const messagesByHost = {}
        for (const { hostId, message, vmId } of strandedVms) {
          ;(messagesByHost[hostId] ??= []).push(`${vmId}: ${message}`)
        }
        for (const [hostId, messages] of Object.entries(messagesByHost)) {
          recorder.stepFailed(hostId, 'restoreVms', new Error(`could not migrate VMs back: ${messages.join('; ')}`))
        }
        log.warn('could not migrate all the VMs back to their host', { pool: this.pool.uuid, strandedVms })
      }

      // what the run could not bring home stays in the record, for the
      // operator to see
      recorder.setVmConflicts([
        ...vmsLeftAlone.map(({ hostId, vmId, vmName, powerState }) => ({
          vmId,
          vmName,
          hostId,
          reason: powerState === undefined ? 'deleted' : 'stopped',
        })),
        ...pendingVms.map(({ hostId, message, vmId, vmName }) => ({
          vmId,
          vmName,
          hostId,
          reason: 'migration-failed',
          message,
        })),
      ])
    })
  },
}

export default decorateObject(methods, {
  rollingPoolReboot: deferrable.onError(log.warn),
})
