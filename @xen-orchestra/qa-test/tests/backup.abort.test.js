import assert from 'node:assert'
import { after, before, describe, it } from 'node:test'
import { createLogger } from '@xen-orchestra/log'

import { backupConfig } from '../backup.config.js'
import {
  delay,
  generateBackupJobName,
  getDefaultSchedule,
  getRequiredEnv,
  getScheduleKey,
  TEMPORARY_SCHEDULE_ID,
} from '../utils/index.js'
import {
  assertAborted,
  assertBackupKeptAfterTransfer,
  assertCleanupSkipRequested,
  assertNextRunSucceeded,
  assertNothingLeftBeforeTransfer,
  assertRepositoryCleaned,
  assertStoppedMergeFinished,
  flattenTask,
  isPhaseCaught,
  logRuns,
  maxExportRateFor,
  readAbortedRunTask,
  recordRunObjects,
  resolveOrCreateBackupRepository,
  stopRuns,
  waitForEndedBackupLog,
  waitForPhase,
} from '../utils/backupUtils.js'
import { churnVm } from '../utils/vmChurn.js'
import { setup, teardown } from './setup.js'

const log = createLogger('qa:backup:abort')

const EXECUTION_CONTEXTS = ['main-thread', 'worker']

// The suite cannot read the configuration of the instance: it relies on this declaration, checked before any VM is
// cloned. Without it, the suite is skipped: it takes hours, and `yarn qa` and `yarn report` run every test file.
const executionContext = process.env.BACKUP_EXECUTION_CONTEXT || undefined
if (executionContext !== undefined) {
  if (!EXECUTION_CONTEXTS.includes(executionContext)) {
    throw new Error(
      `BACKUP_EXECUTION_CONTEXT must be ${EXECUTION_CONTEXTS.join(' or ')}, as the [backups] disableWorkers setting ` +
        `of the tested instance (true: main-thread), got: ${JSON.stringify(executionContext)}`
    )
  }
  log.info(`scenarios run in the ${executionContext} context`)
}

const PROXY_ID = process.env.PROXY_ID || undefined

if (executionContext !== undefined && PROXY_ID !== undefined) {
  const name = getRequiredEnv('BACKUP_REPOSITORY_NAME')
  const proxyName = getRequiredEnv('PROXY_BACKUP_REPOSITORY_NAME')
  const lcName = name.toLowerCase()
  const lcProxyName = proxyName.toLowerCase()
  if (lcName.includes(lcProxyName) || lcProxyName.includes(lcName)) {
    throw new Error(
      `PROXY_BACKUP_REPOSITORY_NAME ("${proxyName}") and BACKUP_REPOSITORY_NAME ("${name}") must not contain each ` +
        `other: a repository is looked up by a substring of its name, whatever the case`
    )
  }
}

const TARGETS = [
  { label: `xo-server (${executionContext})` },
  { label: 'proxy', proxy: PROXY_ID, skip: PROXY_ID === undefined && 'PROXY_ID is not set' },
]

// a run, an abort, and the next run with its health check
const SCENARIO_TIMEOUT = 30 * 60_000

// a base run, the run under test, and the next run with its health check
const MERGE_SCENARIO_TIMEOUT = 60 * 60_000

// a level 1 abort lets the run clean up
const STOP_RUNS_TIMEOUT = 10 * 60_000

const CHURN_TIMEOUT = 10 * 60_000

// Left to a scenario after its timeout, to throw, then log and stop its runs: node:test does not stop the body of a
// test that times out, and starts the next one, on the same VMs. The waits stop at the timeout of the scenario, but not
// a write in the VM.
const TIMEOUT_MARGIN = CHURN_TIMEOUT + STOP_RUNS_TIMEOUT + 5 * 60_000

// written in the VM between the base run and the run under test, so that the merge lasts long enough to be caught: on
// a local repository, 1 GiB merges in about 8 seconds
const MERGE_CHURN_MB = 512

// VHD directories, which S3 and Azure always use: once started, their merge completes
const VHD_DIRECTORY_URL = /^(s3|azur)|[?&]useVhdDirectory=true\b/

// Left to a merge to stop after a level 2 abort: the blocks being copied, or its last steps, which are not stopped.
// Shorter than the merge of `MERGE_CHURN_MB`, so that a merge which ignores the abort is still pending after it.
const MERGE_STOP_DELAY = 1_000

// Left to `vmstart` to stop after an abort, well under the 10 minutes `HealthCheckVmBackup` waits for the restored VM
const VMSTART_STOP_TIMEOUT = 2 * 60_000

/**
 * Creates the job of one scenario, on the repository and the proxy of its target. The teardown deletes it, with its
 * backups.
 *
 * @param {Object} context - the scenario on its target: `dispatchClient`, `tracker`, `backupRepository`, `proxy`
 * @param {Object} vm - the VM to back up
 * @param {Object} [settings] - settings of the schedule, merged into the default ones (e.g. `maxExportRate`)
 * @param {Object} [options]
 * @param {boolean} [options.healthCheck=true] - restore and boot each backup on `SR_ID`
 * @param {string} [options.replicationSr] - replicate to this SR instead of backing up to the repository
 * @returns {Promise<{jobId: string, scheduleId: string, exportRetention: number}>}
 */
async function createJob(
  { dispatchClient, tracker, backupRepository, proxy },
  vm,
  settings = {},
  { healthCheck = true, replicationSr } = {}
) {
  const name = generateBackupJobName()
  const config = backupConfig(name, getDefaultSchedule(), vm, backupRepository, {
    healthCheckSr: healthCheck ? getRequiredEnv('SR_ID') : undefined,
  })
  Object.assign(config.settings[TEMPORARY_SCHEDULE_ID], settings)
  if (proxy !== undefined) {
    config.proxy = proxy
  }
  if (replicationSr !== undefined) {
    config.remotes = {}
    config.srs = { [replicationSr]: true }
  }

  const jobId = await dispatchClient.backup.createBackupJob(config)
  tracker.trackResource('backupJob', jobId, { name, mode: config.mode })
  const scheduleId = getScheduleKey(await dispatchClient.backup.details(jobId))
  tracker.trackResource('schedule', scheduleId, { name, backupJobId: jobId })
  return { jobId, scheduleId, exportRetention: config.settings[TEMPORARY_SCHEDULE_ID].exportRetention }
}

/**
 * Starts a run of a job, recorded in `context.runs`: a failed scenario logs and stops all its runs.
 *
 * @param {Object} context - the scenario on its target, see `createJob()`, its `runs`, and the `signal` of its timeout
 * @param {{jobId: string, scheduleId: string}} job
 * @returns {Promise<{actionTaskId: string, runTaskId: string}>}
 */
async function startRun({ dispatchClient, runs }, { jobId, scheduleId }) {
  const run = { jobId }
  runs.push(run)
  try {
    const started = await dispatchClient.backup.startJob(jobId, scheduleId)
    run.runTaskId = started.runTaskId
    return started
  } catch (error) {
    run.actionTaskId = error.actionTaskId
    throw error
  }
}

/**
 * Runs the job of a scenario again, without an abort, and checks that it ends `success` with a successful health check
 * (spec "Each scenario ends with a successful next run"). A job created without a health check gets one first.
 *
 * @param {Object} context - the scenario on its target, see `startRun()`
 * @param {{jobId: string, scheduleId: string}} job
 * @returns {Promise<Object>} the ended run task
 */
async function checkNextRun(context, { jobId, scheduleId }) {
  const { dispatchClient, signal } = context
  const { settings } = await dispatchClient.backup.details(jobId)
  if (settings[scheduleId].healthCheckSr === undefined) {
    await dispatchClient.backup.updateBackupJob(jobId, {
      settings: { ...settings, [scheduleId]: { ...settings[scheduleId], healthCheckSr: getRequiredEnv('SR_ID') } },
    })
  }

  const { runTaskId } = await startRun(context, { jobId, scheduleId })
  const runTask = await dispatchClient.task.wait(runTaskId, { signal })
  assertNextRunSucceeded(runTask)
  return runTask
}

/**
 * Prepares the merge of the run under test (design 5): a base run, then data written in the VM, which the run under
 * test transfers, then merges with the base, since the job keeps a single backup.
 *
 * The job has no health check until its next run: in a run, the health check comes before the merge, and restores the
 * whole disk.
 *
 * @param {TestContext} t
 * @param {Object} context - the scenario on its target, see `startRun()`
 * @param {Object} vm
 * @returns {Promise<{jobId: string, scheduleId: string, exportRetention: number}|undefined>} the job, or `undefined`
 *   when the scenario is skipped
 */
async function prepareMerge(t, context, vm) {
  const { dispatchClient, signal } = context
  const churn = async sizeMb =>
    churnVm({
      ip: await dispatchClient.vm.waitForGuestIp(vm.uuid, 120_000),
      identityFile: process.env.TEST_VM_SSH_KEY || undefined,
      user: process.env.TEST_VM_SSH_USER || 'root',
      sizeMb,
      timeout: CHURN_TIMEOUT,
    })

  // checked before the base run, which lasts minutes
  try {
    await churn(1)
  } catch (error) {
    log.warn('SSH to the test VM failed', { error })
    t.skip(`SSH to the test VM failed: ${error.cause?.message ?? error.message}`)
    return
  }

  const job = await createJob(context, vm, { exportRetention: 1 }, { healthCheck: false })
  const { runTaskId } = await startRun(context, job)
  const baseRun = await dispatchClient.task.wait(runTaskId, { signal })
  assert.strictEqual(
    baseRun.status,
    'success',
    `the base run ${runTaskId} should end success, ended: ${baseRun.status}`
  )

  await churn(MERGE_CHURN_MB)
  return job
}

/**
 * Aborts a run once its `phase` is pending, and waits for its end.
 *
 * When the phase ends, or the run ends, before the abort is accepted, the scenario is skipped: only the timestamps of
 * the server decide whether the abort landed in the phase.
 *
 * @param {TestContext} t
 * @param {Object} context - the scenario on its target, see `startRun()`
 * @param {string} runTaskId
 * @param {string} phase - name of the subtask to abort during
 * @param {Object} [options]
 * @param {string} [options.after] - name of a phase that must have ended before, see `waitForPhase()`
 * @param {() => Promise<void>} [options.abort] - sends the abort, a level 1 abort of the run task by default
 * @returns {Promise<Object|undefined>} the ended run task, or `undefined` when the scenario is skipped
 */
async function abortDuring(
  t,
  { dispatchClient, signal },
  runTaskId,
  phase,
  { after, abort = () => dispatchClient.task.abort(runTaskId) } = {}
) {
  const skip = async reason => {
    await dispatchClient.task.wait(runTaskId, { signal })
    t.skip(reason)
  }

  const phaseTask = await waitForPhase(dispatchClient, runTaskId, phase, { after, signal })
  if (phaseTask === undefined) {
    return skip(`${phase} ended before the abort`)
  }
  if (!(await sendAbort(dispatchClient, runTaskId, abort))) {
    return skip('the run ended before the abort')
  }
  if (!isPhaseCaught(await readAbortedRunTask(dispatchClient, runTaskId), phaseTask)) {
    return skip(`${phase} ended before the abort`)
  }
  return dispatchClient.task.wait(runTaskId, { signal })
}

/**
 * Sends an abort, and tells whether it reached the run: XO answers 404 to the abort of a run that has just ended.
 *
 * @param {DispatchClient} dispatchClient
 * @param {string} runTaskId
 * @param {() => Promise<void>} abort - sends the abort, of the run task or of a task it follows
 * @returns {Promise<boolean>} `false` when the run ended before the abort
 */
async function sendAbort(dispatchClient, runTaskId, abort) {
  try {
    await abort()
    return true
  } catch (error) {
    if (error.status === 404 && (await dispatchClient.task.details(runTaskId)).status !== 'pending') {
      return false
    }
    throw error
  }
}

const SCENARIOS = [
  {
    title: 'level 1 during the snapshot',
    proxy: true,
    async run(t, context) {
      const { backupRepository, dispatchClient, vms } = context
      const vm = vms[0]
      const job = await createJob(context, vm)
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })

      const { runTaskId } = await startRun(context, job)
      if ((await abortDuring(t, context, runTaskId, 'snapshot')) === undefined) {
        return
      }

      const { runTask } = await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertRepositoryCleaned(runTask)
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      await assertNothingLeftBeforeTransfer(dispatchClient, before, after, { jobId: job.jobId })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'level 1 during the transfer to a backup repository',
    proxy: true,
    async run(t, context) {
      const { backupRepository, dispatchClient, vms } = context
      const vm = vms[0]
      const job = await createJob(context, vm, {
        maxExportRate: await maxExportRateFor(dispatchClient, vm),
      })
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })

      const { runTaskId } = await startRun(context, job)
      if ((await abortDuring(t, context, runTaskId, 'transfer')) === undefined) {
        return
      }

      const { runTask } = await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertRepositoryCleaned(runTask)
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      await assertNothingLeftBeforeTransfer(dispatchClient, before, after, { jobId: job.jobId })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'level 1 during the CR/DR import',
    async run(t, context) {
      const replicationSr = process.env.REPLICATION_DESTINATION_SR_ID || undefined
      if (replicationSr === undefined) {
        t.skip('REPLICATION_DESTINATION_SR_ID is not set')
        return
      }
      const { dispatchClient, vms } = context
      const vm = vms[0]
      const job = await createJob(
        context,
        vm,
        { maxExportRate: await maxExportRateFor(dispatchClient, vm), copyRetention: 1 },
        { replicationSr }
      )
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId })

      const { runTaskId } = await startRun(context, job)
      if ((await abortDuring(t, context, runTaskId, 'transfer')) === undefined) {
        return
      }

      await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId })
      await assertNothingLeftBeforeTransfer(dispatchClient, before, after, { jobId: job.jobId })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'level 1 during the merge',
    proxy: true,
    timeout: MERGE_SCENARIO_TIMEOUT,
    async run(t, context) {
      const { backupRepository, dispatchClient, vms } = context
      const vm = vms[2]
      const job = await prepareMerge(t, context, vm)
      if (job === undefined) {
        return
      }
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })

      const { runTaskId } = await startRun(context, job)
      if ((await abortDuring(t, context, runTaskId, 'merge', { after: 'transfer' })) === undefined) {
        return
      }

      const { runTask } = await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertRepositoryCleaned(runTask)
      const merges = flattenTask(runTask).filter(task => task.properties?.name === 'merge')
      assert(
        merges.every(task => task.status === 'success'),
        `the merge should complete, ended: ${merges.map(task => task.status).join(', ')}`
      )
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      assertBackupKeptAfterTransfer(before, after, { retention: job.exportRetention })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'level 2 during the merge',
    proxy: true,
    timeout: MERGE_SCENARIO_TIMEOUT,
    async run(t, context) {
      const { backupRepository, dispatchClient, signal, vms } = context
      if (VHD_DIRECTORY_URL.test(backupRepository.url)) {
        t.skip('a merge of VHD directories completes after a level 2 abort')
        return
      }
      const vm = vms[2]
      const job = await prepareMerge(t, context, vm)
      if (job === undefined) {
        return
      }

      const { runTaskId } = await startRun(context, job)
      // level 1 once the transfer has ended: the run goes on with its cleanup, which holds the merge
      if ((await waitForPhase(dispatchClient, runTaskId, 'clean-vm', { after: 'transfer', signal })) === undefined) {
        await dispatchClient.task.wait(runTaskId, { signal })
        t.skip('clean-vm ended before the abort')
        return
      }
      if (!(await sendAbort(dispatchClient, runTaskId, () => dispatchClient.task.abort(runTaskId)))) {
        await dispatchClient.task.wait(runTaskId, { signal })
        t.skip('the run ended before the abort')
        return
      }
      const mergeTask = await waitForPhase(dispatchClient, runTaskId, 'merge', { after: 'transfer', signal })
      const abortLevel2 = () => dispatchClient.task.abort(runTaskId, { skipCleanup: true })
      if (mergeTask === undefined || !(await sendAbort(dispatchClient, runTaskId, abortLevel2))) {
        await dispatchClient.task.wait(runTaskId, { signal })
        t.skip('merge ended before the abort')
        return
      }

      const findMerge = runTask => flattenTask(runTask).find(task => task.id === mergeTask.id)
      await delay(MERGE_STOP_DELAY)
      const { status: statusAfterDelay } = findMerge(await dispatchClient.task.details(runTaskId))
      const runTask = await dispatchClient.task.wait(runTaskId, { signal })
      assertCleanupSkipRequested(runTask)
      // the skip of the cleanup is recorded without a time: a merge stopped by it does not end `success`
      if (findMerge(runTask).status === 'success') {
        assert.notStrictEqual(
          statusAfterDelay,
          'pending',
          `the merge should stop after the level 2 abort, it was still running ${MERGE_STOP_DELAY} ms later and completed`
        )
        t.skip('merge ended before the abort')
        return
      }

      await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertStoppedMergeFinished(await checkNextRun(context, job))
      const { backups } = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      assert.strictEqual(
        backups.length,
        job.exportRetention,
        `the repository should list the ${job.exportRetention} backup the retention keeps, lists: ${backups.join(', ')}`
      )
    },
  },
  {
    title: 'level 2 chained to level 1 during the transfer',
    proxy: true,
    async run(t, context) {
      const { backupRepository, dispatchClient, vms } = context
      const vm = vms[0]
      const job = await createJob(context, vm, {
        maxExportRate: await maxExportRateFor(dispatchClient, vm),
      })
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })

      const { runTaskId } = await startRun(context, job)
      // the cleanup after an aborted transfer lasts under a second: level 2 follows level 1 at once (design 6)
      const abortBothLevels = async () => {
        await dispatchClient.task.abort(runTaskId)
        await dispatchClient.task.abort(runTaskId, { skipCleanup: true })
      }
      if ((await abortDuring(t, context, runTaskId, 'transfer', { abort: abortBothLevels })) === undefined) {
        return
      }

      const { runTask } = await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertCleanupSkipRequested(runTask)
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      await assertNothingLeftBeforeTransfer(dispatchClient, before, after, { jobId: job.jobId, cleanupSkipped: true })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'level 1 while the health check waits for the restored VM',
    async run(t, context) {
      const { backupRepository, dispatchClient, vms } = context
      const vm = vms[0]
      const job = await createJob(context, vm)
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })

      const { runTaskId } = await startRun(context, job)
      // `vmstart` boots the restored VM and waits for its guest tools, after the restore of the backup
      if ((await abortDuring(t, context, runTaskId, 'vmstart')) === undefined) {
        return
      }

      const { runTask } = await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertRepositoryCleaned(runTask)
      const vmStart = flattenTask(runTask).find(task => task.properties?.name === 'vmstart')
      assert.notStrictEqual(vmStart.status, 'success', 'the health check should not wait for the restored VM to boot')
      const sinceAbort = vmStart.end - runTask.abortionRequestedAt
      assert(
        sinceAbort < VMSTART_STOP_TIMEOUT,
        `the health check should stop waiting for the restored VM, stopped ${sinceAbort / 1000} s after the abort`
      )
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      assertBackupKeptAfterTransfer(before, after, { retention: job.exportRetention })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'level 1 abort of the "run schedule" action during the transfer',
    async run(t, context) {
      const { backupRepository, dispatchClient, vms } = context
      const vm = vms[0]
      const job = await createJob(context, vm, {
        maxExportRate: await maxExportRateFor(dispatchClient, vm),
      })
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })

      const { actionTaskId, runTaskId } = await startRun(context, job)
      const abort = () => dispatchClient.task.abort(actionTaskId)
      if ((await abortDuring(t, context, runTaskId, 'transfer', { abort })) === undefined) {
        return
      }

      const { runTask } = await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertRepositoryCleaned(runTask)
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      await assertNothingLeftBeforeTransfer(dispatchClient, before, after, { jobId: job.jobId })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'level 1 abort twice during the transfer',
    async run(t, context) {
      const { backupRepository, dispatchClient, vms } = context
      const vm = vms[0]
      const job = await createJob(context, vm, {
        maxExportRate: await maxExportRateFor(dispatchClient, vm),
      })
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })

      const { runTaskId } = await startRun(context, job)
      // the second abort, sent while the run is pending, must be answered like the first one
      const abortTwice = async () => {
        await dispatchClient.task.abort(runTaskId)
        await dispatchClient.task.abort(runTaskId)
      }
      if ((await abortDuring(t, context, runTaskId, 'transfer', { abort: abortTwice })) === undefined) {
        return
      }

      const { runTask } = await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertRepositoryCleaned(runTask)
      const requests = runTask.infos.filter(info => info.message === 'abort requested')
      assert.strictEqual(
        requests.length,
        1,
        `the run task should record a single abort request, records: ${JSON.stringify(requests)}`
      )
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      await assertNothingLeftBeforeTransfer(dispatchClient, before, after, { jobId: job.jobId })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'level 1 abort of one of two jobs running at the same time',
    proxy: true,
    async run(t, context) {
      const { backupRepository, dispatchClient, signal, vms } = context
      const [vm, otherVm] = vms
      const job = await createJob(context, vm, {
        maxExportRate: await maxExportRateFor(dispatchClient, vm),
      })
      const otherJob = await createJob(
        context,
        otherVm,
        { maxExportRate: await maxExportRateFor(dispatchClient, otherVm) },
        { healthCheck: false }
      )
      const before = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })

      const { runTaskId: otherRunTaskId } = await startRun(context, otherJob)
      const { runTaskId } = await startRun(context, job)
      const runTask = await abortDuring(t, context, runTaskId, 'transfer')
      if (runTask === undefined) {
        await dispatchClient.task.wait(otherRunTaskId, { signal })
        return
      }

      const otherRunTask = await dispatchClient.task.wait(otherRunTaskId, { signal })
      if (otherRunTask.end <= runTask.abortionRequestedAt) {
        t.skip('the other run ended before the abort')
        return
      }
      assert.strictEqual(
        otherRunTask.status,
        'success',
        `the run of the other job should end success, ended: ${otherRunTask.status}`
      )
      await assertAborted(dispatchClient, { runTaskId, jobId: job.jobId })
      assertRepositoryCleaned(runTask)
      const after = await recordRunObjects(dispatchClient, { vm, jobId: job.jobId, backupRepository })
      await assertNothingLeftBeforeTransfer(dispatchClient, before, after, { jobId: job.jobId })
      await checkNextRun(context, job)
    },
  },
  {
    title: 'GET /rest/v0/tasks/{id}?wait=true answers once the run has ended',
    async run(t, context) {
      const { dispatchClient, signal, vms } = context
      const job = await createJob(context, vms[0], {}, { healthCheck: false })

      const { runTaskId } = await startRun(context, job)
      assert.strictEqual((await dispatchClient.task.details(runTaskId)).status, 'pending')

      const answer = await dispatchClient.task.wait(runTaskId, { signal })
      assert.notStrictEqual(answer.status, 'pending', 'the wait should answer once the run has ended')
      assert.notStrictEqual(answer.end, undefined, 'the run task should have ended')
      assert.strictEqual(answer.status, (await dispatchClient.task.details(runTaskId)).status)
    },
  },
  {
    title: 'level 1 abort of an ended run answers 404',
    async run(t, context) {
      const { dispatchClient, signal, vms } = context
      const { jobId, scheduleId } = await createJob(context, vms[0], {}, { healthCheck: false })

      const { runTaskId } = await startRun(context, { jobId, scheduleId })
      const runTask = await dispatchClient.task.wait(runTaskId, { signal })
      const backupLog = await waitForEndedBackupLog(dispatchClient, jobId)

      await assert.rejects(dispatchClient.task.abort(runTaskId), error => {
        assert.strictEqual(error.status, 404, `the abort should answer 404, answered: ${error.message}`)
        // the REST API answers the noSuchObject error with its message and data, not its code
        assert.deepStrictEqual(JSON.parse(error.body).data, { id: runTaskId, type: 'task' })
        return true
      })
      assert.deepStrictEqual(await dispatchClient.task.details(runTaskId), runTask, 'the run task should be unchanged')
      assert.deepStrictEqual(
        await dispatchClient.backupLog.getLatestForJob(jobId),
        backupLog,
        'the backup log should be unchanged'
      )
    },
  },
]

describe('Backup abort', { skip: executionContext === undefined && 'BACKUP_EXECUTION_CONTEXT is not set' }, () => {
  let dispatchClient
  let tracker
  let vms
  let defaultBackupRepository

  before(async () => {
    // the second VM serves the two jobs scenario, the third the merge scenarios, whose writes would slow down the
    // transfers of the others
    ;({ dispatchClient, tracker, vms, backupRepository: defaultBackupRepository } = await setup({ requiredVmQty: 3 }))
  })

  for (const target of TARGETS) {
    describe(target.label, { skip: target.skip }, () => {
      const context = { proxy: target.proxy }

      before(async () => {
        Object.assign(context, {
          dispatchClient,
          tracker,
          vms,
          backupRepository:
            target.proxy === undefined
              ? defaultBackupRepository
              : // not tracked: the tracker holds a single repository, and the next run reuses this one, which the
                // deletion of the jobs empties of their backups
                await resolveOrCreateBackupRepository(dispatchClient, undefined, {
                  name: getRequiredEnv('PROXY_BACKUP_REPOSITORY_NAME'),
                  url: getRequiredEnv('PROXY_BACKUP_REPOSITORY_URL'),
                  proxy: target.proxy,
                }),
        })
      })

      for (const scenario of SCENARIOS) {
        if (target.proxy !== undefined && !scenario.proxy) {
          continue
        }
        const timeout = scenario.timeout ?? SCENARIO_TIMEOUT
        it(scenario.title, { timeout: timeout + TIMEOUT_MARGIN }, async t => {
          const runs = []
          try {
            await scenario.run(t, { ...context, runs, signal: AbortSignal.timeout(timeout) })
          } catch (error) {
            await logRuns(dispatchClient, runs)
            await stopRuns(dispatchClient, runs, { timeout: STOP_RUNS_TIMEOUT })
            throw error
          }
        })
      }
    })
  }

  after(async () => {
    await teardown(dispatchClient, tracker)
  })
})
