import { createLogger } from '@xen-orchestra/log'
import { findInfoByMessage, waitUntil } from './index.js'
import assert from 'node:assert'
import { getSyncedHandler } from '@xen-orchestra/fs'

const log = createLogger('xo:qa-test:backup-utils')

/**
 * Asserts that a backup repository is empty (contains no VM backups).
 *
 * This safety check prevents tests from running against repositories that
 * already contain data, which could lead to accidental data loss if the
 * repository is misconfigured to point at a production remote.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {{id: string, name: string}} repository - The backup repository to check
 * @throws {Error} If the repository contains existing backups
 */
export const assertRepositoryEmpty = async (dispatchClient, repository) => {
  const backups = await dispatchClient.backup.listVmBackups([repository.id])
  // xo-server returns `null` for a repository whose listing failed
  if (backups[repository.id] === null) {
    throw new Error(
      `Failed to list the backups of repository "${repository.name}" (${repository.id}), check the xo-server logs`
    )
  }
  const count = Object.values(backups).flatMap(vmBackups => Object.values(vmBackups).flat()).length

  if (count > 0) {
    const message =
      `Repository "${repository.name}" (${repository.id}) contains ${count} existing backup(s). ` +
      `Tests require empty repositories to avoid accidental data loss. ` +
      `Please purge the backups manually or use a dedicated test repository.`
    log.warn(message, { repositoryName: repository.name, repositoryId: repository.id, count })
    throw new Error(message)
  }
}

/**
 * Asserts that a backup repository's URL matches the URL declared in the .env.
 *
 * The QA suite identifies repositories by name (e.g. `BACKUP_REPOSITORY_NAME`)
 * but it is the URL that determines where data physically lands. If a repository
 * with the expected name already exists on the XO server but points at a different
 * location, tests would silently operate on the wrong remote. This check fails fast
 * so that the operator can either delete the misconfigured remote in XO or update
 * the .env to match it.
 *
 * Passwords are stripped before comparison: XO obfuscates stored remote passwords,
 * so comparing credentials would always fail for existing remotes.
 *
 * @param {{id: string, name: string, url: string}} repository - Repository as returned by the REST API
 * @param {string} expectedUrl - Full @xen-orchestra/fs URL expected by the test (from `BACKUP_REPOSITORY_URL`)
 * @throws {Error} If `repository.url` does not match `expectedUrl` (ignoring password)
 */
export const assertRepositoryMatchesConfig = (repository, expectedUrl) => {
  // Strip password from scheme://user:password@host URLs before comparing.
  // XO returns stored URLs with an obfuscated password, so credential comparison
  // would always fail for an already-existing remote.
  const stripPassword = url => url.replace(/(:\/\/[^:@/]+):([^@]+)@/, '$1:***@')

  if (stripPassword(repository.url) !== stripPassword(expectedUrl)) {
    throw new Error(
      `Backup repository "${repository.name}" (${repository.id}) has url "${repository.url}", ` +
        `but the .env requires "${expectedUrl}". ` +
        `Delete this remote in XO and re-run, or update the env to match the existing remote.`
    )
  }
}

/**
 * Same find-or-create logic as tests/setup.js, factored out for reuse by load tests.
 * Only tracks (for teardown) the repository if this call is the one that created it.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {Object} [tracker] - resource tracker, given to delete the repository at teardown when this call creates it
 * @param {Object} options
 * @param {string} options.name - name of the repository, matched as a substring by the lookup
 * @param {string} options.url - @xen-orchestra/fs URL of the repository
 * @param {string} [options.proxy] - id of the XO proxy the repository must be linked to: an existing repository linked
 *   to another proxy, or to none, is refused. A `file://` URL is then a directory of the proxy's machine, not created here
 * @returns {Promise<Object>} the repository, as returned by the REST API
 * @throws {Error} If an existing repository has another URL or another proxy
 */
export async function resolveOrCreateBackupRepository(dispatchClient, tracker, { name, url, proxy }) {
  if (url.startsWith('file://') && proxy === undefined) {
    const { dispose } = await getSyncedHandler({ url })
    await dispose()
  }

  const existing = await dispatchClient.backupRepository.get({ name })
  if (existing) {
    assertRepositoryMatchesConfig(existing, url)
    if (proxy !== undefined && existing.proxy !== proxy) {
      throw new Error(
        `Backup repository "${existing.name}" (${existing.id}) is linked to ` +
          `${existing.proxy === undefined ? 'no proxy' : `the proxy ${existing.proxy}`}, but the .env requires the proxy ${proxy}. ` +
          `Link it to that proxy in XO, or delete it and re-run.`
      )
    }
    return existing
  }

  const id = await dispatchClient.backupRepository.create(name, { url, proxy })
  const created = await dispatchClient.backupRepository.get({ id })
  if (!created) {
    throw new Error(`Failed to retrieve created backup repository ${id}`)
  }
  tracker?.trackResource('backupRepository', id, { name })
  log.debug('Created backup repository', { name, id })
  return created
}

/**
 * Extracts an error message from a backup task's result or error fields.
 *
 * XO backup logs store errors in various locations depending on the error type:
 * - `task.result` as an object with `message` (most common for XAPI errors)
 * - `task.result` as a plain string
 * - `task.result.code` with optional `task.result.params`
 * - `task.error` with a `message` property
 *
 * @param {Object} task - A backup task object from the log
 * @returns {string} Human-readable error message
 */
const extractTaskError = task => {
  // Check task.result (most common location for XO backup errors)
  if (task.result != null) {
    if (typeof task.result === 'string') {
      return task.result
    }
    if (typeof task.result === 'object') {
      if (task.result.message) {
        const code = task.result.code ? `[${task.result.code}] ` : ''
        return `${code}${task.result.message}`
      }
      if (task.result.code) {
        const params = task.result.params ? ` (${task.result.params.join(', ')})` : ''
        return `${task.result.code}${params}`
      }
    }
  }

  // Fallback to task.error
  if (task.error?.message) {
    return task.error.message
  }

  return 'unknown error'
}

/**
 * Recursively extracts error messages from backup result tasks.
 * @param {Object} result - Backup log result
 * @returns {string[]} List of error messages found in failed tasks
 */
export const extractBackupErrors = result => {
  const errors = []
  const walkTasks = tasks => {
    for (const task of tasks ?? []) {
      if (task.status === 'failure') {
        errors.push(`[${task.message}] ${extractTaskError(task)}`)
      }
      if (task.tasks) {
        walkTasks(task.tasks)
      }
    }
  }
  walkTasks(result.tasks)
  return errors
}

/**
 * Asserts that a backup result has succeeded, with detailed error reporting on failure.
 * @param {Object} result - Backup log result
 * @param {string} [context] - Additional context for the error message
 */
export const assertBackupSuccess = (result, context = 'Backup') => {
  if (result.status !== 'success') {
    const errors = extractBackupErrors(result)
    const details = errors.length > 0 ? errors.join(' | ') : 'no task-level error details'
    log.warn(`${context} failed`, { details, tasks: result.tasks })
    assert.strictEqual(result.status, 'success', `${context} should succeed, got '${result.status}': ${details}`)
  }
}

/**
 * Asserts that a backup run performed a synchronized snapshot: all VMs were
 * snapshotted in a single batch phase, before any transfer, and the per-VM
 * backups reused those batched snapshots (no VM was snapshotted twice).
 * @param {Object} result - Backup log result
 * @param {number} vmCount - Number of VMs concerned by this backup job
 */
export const assertSynchronizedSnapshot = (result, vmCount) => {
  const synchronizedInfo = findInfoByMessage(result, 'synchronized snapshot')
  assert(synchronizedInfo, `Synchronized backup should have batched snapshots`)
  const batchedVms = synchronizedInfo.data?.vms
  assert(
    batchedVms?.length === vmCount,
    `Synchronized backup should have made a snapshot per vm (expected ${vmCount}, found ${batchedVms?.length})`
  )

  // Collect every task with a given message across the whole task tree.
  const collectByMessage = message => {
    const found = []
    const walk = tasks => {
      for (const task of tasks ?? []) {
        if (task.message === message) {
          found.push(task)
        }
        if (task.tasks) {
          walk(task.tasks)
        }
      }
    }
    walk(result.tasks)
    return found
  }

  // Every snapshot must come from the batch phase: there should be exactly one
  // 'snapshot' task per VM (the batched ones) and none taken again during the
  // per-VM backup. A larger count means a VM was snapshotted a second time at
  // transfer time, i.e. the backup did NOT reuse the synchronized snapshot.
  //
  // Those tasks are subtasks of the VM they belong to, batched or not, hence
  // the recursive walk: the batch phase does not have a task of its own, it is
  // only reported by the 'synchronized snapshot' info above.
  const snapshots = collectByMessage('snapshot')
  assert(
    snapshots.length === vmCount,
    `Synchronized backup should reuse the batched snapshots (expected ${vmCount} 'snapshot' tasks, found ${snapshots.length})`
  )

  const transfers = collectByMessage('transfer')
  assert(transfers.length > 0, `Synchronized backup should have transfered snapshots.`)

  const earliestStart = Math.min(...transfers.map(t => t.start))
  const latestSnapshotEnd = Math.max(...snapshots.map(t => t.end))
  assert(latestSnapshotEnd <= earliestStart, `Synchronized backup snapshots should be complete before transfer starts`)
}

/**
 * Asserts that every backup of the VM on the repository records the space it uses, consistently between the archive and its disks
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {{ id: string, name: string }} backupRepository
 * @param {string} vmUuid
 * @returns {Promise<void>}
 */
export const assertArchivesSizeOnDisk = async (dispatchClient, backupRepository, vmUuid) => {
  const backups = await dispatchClient.backup.listVmBackups([backupRepository.id])
  const archives = backups[backupRepository.id]?.[vmUuid] ?? []

  assert.ok(archives.length > 0, `no backup of VM ${vmUuid} on repository ${backupRepository.name}`)

  for (const archive of archives) {
    assert.strictEqual(typeof archive.sizeOnDisk, 'number', `${archive.id}: sizeOnDisk must be a number`)
    assert.ok(archive.sizeOnDisk > 0, `${archive.id}: sizeOnDisk must be higher than 0`)

    if (archive.mode === 'delta') {
      let totalDiskSizeOnDisk = 0
      for (const disk of archive.disks) {
        assert.strictEqual(typeof disk.sizeOnDisk, 'number', `${archive.id} ${disk.id}: sizeOnDisk must be a number`)
        assert.ok(disk.sizeOnDisk > 0, `${archive.id} ${disk.id}: sizeOnDisk must be higher than 0`)

        totalDiskSizeOnDisk += disk.sizeOnDisk
      }

      assert.strictEqual(
        archive.sizeOnDisk,
        totalDiskSizeOnDisk,
        `${archive.id}: disks sizeOnDisk sum should match archive sizeOnDisk`
      )
    } else {
      assert.deepStrictEqual(archive.disks, [], `${archive.id}: disks should be empty`)
    }
  }
}

// =============================================================================
// ABORT UTILITIES
// =============================================================================

/**
 * Lists a task and its subtasks, depth first.
 *
 * @param {Object} task - Task as returned by `GET /rest/v0/tasks/:id`, its subtasks in `tasks`
 * @returns {Object[]}
 */
export const flattenTask = task => [task, ...(task.tasks ?? []).flatMap(flattenTask)]

/**
 * Polls a backup run task every 250 ms until its subtask `phase` is pending.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {string} runTaskId - ID of the run task of the job (named `backup run`)
 * @param {string} phase - Name of the subtask (`snapshot`, `transfer`, `merge`, `health check`…)
 * @param {Object} [options]
 * @param {string} [options.after] - Name of a subtask which must have ended before the phase starts: `clean-vm` runs
 *   before and after the transfer, only the second one holds the merge
 * @param {AbortSignal} [options.signal] - Stops the polling
 * @returns {Promise<Object|undefined>} The pending subtask, or `undefined` when the phase, or the run, ends first
 * @throws {Error} When `signal` is aborted first
 */
export async function waitForPhase(dispatchClient, runTaskId, phase, { after, signal } = {}) {
  for (;;) {
    if (signal?.aborted) {
      throw new Error(`stopped waiting for ${phase} in the run task ${runTaskId}`, { cause: signal.reason })
    }

    const runTask = await dispatchClient.task.details(runTaskId)
    const subtasks = flattenTask(runTask)

    const afterEnd =
      after === undefined
        ? -Infinity
        : subtasks.find(task => task.properties?.name === after && task.end !== undefined)?.end
    const phaseTask =
      afterEnd === undefined
        ? undefined
        : subtasks.find(task => task.properties?.name === phase && task.start >= afterEnd)

    if (phaseTask?.status === 'pending') {
      return phaseTask
    }
    if (phaseTask !== undefined || runTask.status !== 'pending') {
      log.debug('Phase not caught', { runTaskId, phase, after, runStatus: runTask.status, phaseTask })
      return
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
}

/**
 * Reads a run task once it records the abort request, or has ended, for 30 seconds at most: a run in a backup worker
 * or on a proxy records the request when the event comes back from there, after the answer to the abort.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {string} runTaskId
 * @returns {Promise<Object>} the run task
 */
export async function readAbortedRunTask(dispatchClient, runTaskId) {
  const deadline = Date.now() + 30_000
  for (;;) {
    const runTask = await dispatchClient.task.details(runTaskId)
    if (runTask.abortionRequestedAt !== undefined || runTask.status !== 'pending' || Date.now() > deadline) {
      return runTask
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
}

/**
 * Tells whether an abort landed while a phase was pending, from the timestamps of the server only.
 *
 * XO accepts the abort of a run that has just ended in its backup worker or on its proxy, as long as its end has not
 * come back from there: such a run ends without recording the request.
 *
 * @param {Object} runTask - Run task, from `readAbortedRunTask()`
 * @param {Object} phaseTask - The subtask returned by `waitForPhase()`
 * @returns {boolean} True when the subtask had not ended when the abort was requested
 */
export function isPhaseCaught(runTask, phaseTask) {
  const { abortionRequestedAt } = runTask
  if (abortionRequestedAt === undefined && runTask.status !== 'pending') {
    return false
  }
  assert.notStrictEqual(abortionRequestedAt, undefined, `the run task ${runTask.id} should record the abort request`)

  const phase = flattenTask(runTask).find(task => task.id === phaseTask.id) ?? phaseTask
  // a phase that stops at once may end in the millisecond of the request: it records the abort it got while pending
  return phase.end === undefined || phase.end > abortionRequestedAt || phase.abortionRequestedAt !== undefined
}

// the transfer should last about this long, so that a poll every 250 ms sees it pending
const TARGET_TRANSFER_DURATION = 60

// never below, so that a mistaken size cannot make a transfer last for hours
const MIN_EXPORT_RATE = 1024 * 1024

/**
 * The `maxExportRate` (bytes per second) which makes the first, full, transfer of a VM last about a minute.
 *
 * The virtual size of the disks is used: the disks of a fast clone hold almost nothing of their own, their data is in
 * the base they share with the reference VM. It is larger than the data transferred, so the transfer is shorter than
 * the target, never longer.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {Object} vm - VM as returned by the REST API
 * @returns {Promise<number>}
 */
export async function maxExportRateFor(dispatchClient, vm) {
  const vdis = await dispatchClient.restApiClient.get(`/rest/v0/vms/${vm.uuid}/vdis?fields=size`)
  const size = vdis.reduce((sum, vdi) => sum + vdi.size, 0)
  return Math.max(MIN_EXPORT_RATE, Math.round(size / TARGET_TRANSFER_DURATION))
}

// added to the name of a VDI until the end of its import, see `importIncrementalVm()` in `@xen-orchestra/backups`
const IMPORTING_VDI_PREFIX = /^\[Importing\] /

/**
 * Tells whether a VM is named after another one: a replica, or a VM restored by the health check, has the name of the
 * VM in its own. The test VMs are numbered: `…-QA-Test-12` is not named after `…-QA-Test-1`.
 *
 * @param {string} name
 * @param {string} vmName - Name of the VM backed up
 * @returns {boolean}
 */
const isNamedAfter = (name, vmName) =>
  name
    .split(vmName)
    .slice(1)
    .some(rest => !/^\d/.test(rest))

/**
 * Records what a backup run of a VM can leave behind, to compare before and after the run under test.
 *
 * The pool is shared: only the objects tied to the VM or to the job count, the backups of the VM made by the job (the
 * jobs of the other scenarios keep theirs until the teardown), the snapshots of the VM, the VMs carrying the job in
 * `other['xo:backup:job']` or named after the VM (a replica being imported and a VM restored by the health check are
 * not tagged yet), and the VDIs named like the disks of the VM, with the prefix they carry during their import or not.
 *
 * Every clone of the reference VM has disks of the same names: a VDI attached to a VM (or a template) that is not one
 * of the run is not recorded. One attached to nothing, or to a control domain only, is.
 *
 * The repository is listed again, not read from the listing XO keeps for a minute, which may predate the run.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {Object} options
 * @param {Object} options.vm - VM backed up by the job
 * @param {string} options.jobId
 * @param {Object} [options.backupRepository] - Repository of the job, none for a replication job
 * @returns {Promise<{backups: string[], snapshots: string[], vms: string[], vdis: string[]}>} IDs of each kind
 * @throws {Error} When the listing of the repository fails: it would count as a repository without backups
 */
export async function recordRunObjects(dispatchClient, { vm, jobId, backupRepository }) {
  const restApiClient = dispatchClient.restApiClient
  const [backupsByRemote, { snapshots }, vms, controllers, vdis, disks] = await Promise.all([
    backupRepository === undefined
      ? {}
      : dispatchClient.backup.listVmBackups([backupRepository.id], { forceRefresh: true }),
    restApiClient.get(`/rest/v0/vms/${vm.uuid}?fields=snapshots`),
    restApiClient.get('/rest/v0/vms?fields=uuid,name_label,other'),
    restApiClient.get('/rest/v0/vm-controllers?fields=uuid'),
    restApiClient.get('/rest/v0/vdis?fields=uuid,name_label'),
    restApiClient.get(`/rest/v0/vms/${vm.uuid}/vdis?fields=name_label`),
  ])
  if (backupRepository !== undefined && backupsByRemote[backupRepository.id] === null) {
    throw new Error(`the listing of the backup repository ${backupRepository.id} failed`)
  }
  const diskNames = new Set(disks.map(disk => disk.name_label))
  const runVms = vms
    .filter(
      other =>
        other.other?.['xo:backup:job'] === jobId ||
        (other.uuid !== vm.uuid && isNamedAfter(other.name_label, vm.name_label))
    )
    .map(other => other.uuid)

  // listed after the VDIs, so that a disk cloned in the meantime is seen attached
  const vbds = await restApiClient.get('/rest/v0/vbds?fields=VDI,VM')
  const expectedVms = new Set([...runVms, ...controllers.map(controller => controller.uuid)])
  const otherVdis = new Set(vbds.filter(vbd => vbd.VM !== undefined && !expectedVms.has(vbd.VM)).map(vbd => vbd.VDI))

  return {
    backups: (backupsByRemote[backupRepository?.id]?.[vm.uuid] ?? [])
      .filter(backup => backup.jobId === jobId)
      .map(backup => backup.id),
    snapshots,
    vms: runVms,
    vdis: vdis
      .filter(vdi => diskNames.has(vdi.name_label.replace(IMPORTING_VDI_PREFIX, '')) && !otherVdis.has(vdi.uuid))
      .map(vdi => vdi.uuid),
  }
}

const added = (before, after) => after.filter(id => !before.includes(id))

/**
 * Asserts that a run left no VM and no VDI of its own on the pool.
 *
 * @param {Object} before - `recordRunObjects()` before the run
 * @param {Object} after - `recordRunObjects()` after the end of the run
 */
function assertNoNewPoolObject(before, after) {
  const vms = added(before.vms, after.vms)
  assert.strictEqual(vms.length, 0, `the run should leave no VM of its job, left: ${vms.join(', ')}`)
  const vdis = added(before.vdis, after.vdis)
  assert.strictEqual(
    vdis.length,
    0,
    `the run should leave no VDI named like the disks of the VM, left: ${vdis.join(', ')}`
  )
}

/**
 * Asserts that a run aborted before the end of its transfer left nothing of its own: the same backups of the job as
 * before the run, and no new VM, VDI or snapshot of the run.
 *
 * The job must have no completed run: it has no base snapshot, which a delta job only keeps once it is exported.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {Object} before - `recordRunObjects()` before the run
 * @param {Object} after - `recordRunObjects()` after the end of the run
 * @param {Object} options
 * @param {string} options.jobId
 * @param {boolean} [options.cleanupSkipped=false] - The run got a level 2 abort: it may leave its snapshot, which the
 *   next run removes
 * @returns {Promise<void>}
 */
export async function assertNothingLeftBeforeTransfer(
  dispatchClient,
  before,
  after,
  { jobId, cleanupSkipped = false }
) {
  assert.deepStrictEqual(
    [...after.backups].sort(),
    [...before.backups].sort(),
    `the repository should list the same backups of the job as before the run, lists: ${after.backups.join(', ') || 'none'}`
  )

  const snapshots = added(before.snapshots, after.snapshots)
  const maxSnapshots = cleanupSkipped ? 1 : 0
  assert(
    snapshots.length <= maxSnapshots,
    `the run should leave ${cleanupSkipped ? 'its own snapshot at most' : 'no snapshot'}, left: ${snapshots.join(', ')}`
  )
  for (const id of snapshots) {
    const { other } = await dispatchClient.restApiClient.get(`/rest/v0/vm-snapshots/${id}?fields=other`)
    assert.strictEqual(
      other?.['xo:backup:job'],
      jobId,
      `the snapshot ${id} left by the run should be the one of the job`
    )
  }

  assertNoNewPoolObject(before, after)
}

/**
 * Asserts that a run aborted after its transfer kept its backup: the repository lists the backups the retention keeps,
 * the new one included, and the run left no VM or VDI.
 *
 * @param {Object} before - `recordRunObjects()` before the run
 * @param {Object} after - `recordRunObjects()` after the end of the run
 * @param {Object} options
 * @param {number} options.retention - `exportRetention` of the job
 */
export function assertBackupKeptAfterTransfer(before, after, { retention }) {
  const backups = added(before.backups, after.backups)
  assert.strictEqual(
    backups.length,
    1,
    `the repository should list the backup of the run, new backups: ${backups.join(', ') || 'none'}`
  )
  assert.strictEqual(
    after.backups.length,
    Math.min(retention, before.backups.length + 1),
    `the repository should list the ${retention} backups the retention keeps, lists: ${after.backups.join(', ')}`
  )
  assertNoNewPoolObject(before, after)
}

/**
 * Waits for the latest backup log of a job to end, once its run task has ended: the backup log is written from the
 * same events as the run task, and XO answers with the logs of the last 10 seconds, so it may lag behind.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {string} jobId
 * @returns {Promise<Object>} the ended backup log
 */
export function waitForEndedBackupLog(dispatchClient, jobId) {
  return waitUntil(
    async () => {
      const latest = await dispatchClient.backupLog.getLatestForJob(jobId)
      return latest?.end !== undefined ? latest : false
    },
    500,
    30_000
  )
}

/**
 * Asserts that an aborted run ended `interrupted`, in its run task and in its backup log.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {Object} options
 * @param {string} options.runTaskId
 * @param {string} options.jobId
 * @returns {Promise<{runTask: Object, backupLog: Object}>}
 */
export async function assertAborted(dispatchClient, { runTaskId, jobId }) {
  const runTask = await dispatchClient.task.details(runTaskId)
  assert.strictEqual(runTask.status, 'interrupted', `the run task should end interrupted, ended: ${runTask.status}`)

  const backupLog = await waitForEndedBackupLog(dispatchClient, jobId)
  assert.strictEqual(
    backupLog.status,
    'interrupted',
    `the backup log should end interrupted, ended: ${backupLog.status}`
  )
  return { runTask, backupLog }
}

/**
 * Asserts that the cleanup of the repository succeeded after a level 1 abort: `clean-vm` removes the partial files of
 * the run, which the REST API does not list. Its failure does not change the status of the run.
 *
 * @param {Object} runTask - The ended run task, of a job with a backup repository
 */
export function assertRepositoryCleaned(runTask) {
  // the clean before the transfer ended before the abort, the merge scenario aborts during the one after it
  const cleans = flattenTask(runTask).filter(
    task => task.properties?.name === 'clean-vm' && task.end >= runTask.abortionRequestedAt
  )
  assert(
    cleans.length > 0 && cleans.every(task => task.status === 'success'),
    `the run task ${runTask.id} should have a successful clean-vm after the abort, has: ${cleans.map(task => task.status).join(', ') || 'none'}`
  )
}

/**
 * Asserts that a run task records a level 2 abort: without it, the run got a level 1 abort only.
 *
 * @param {Object} runTask - The ended run task
 */
export function assertCleanupSkipRequested(runTask) {
  const messages = (runTask.infos ?? []).map(info => info.message)
  assert(
    messages.includes('cleanup skip requested'),
    `the run task ${runTask.id} should record the level 2 abort, records: ${messages.join(', ') || 'none'}`
  )
}

/**
 * Asserts that the run that follows an aborted one, without an abort, ended `success` with a successful health check.
 *
 * @param {Object} runTask - The ended run task
 */
export function assertNextRunSucceeded(runTask) {
  assert.strictEqual(
    runTask.status,
    'success',
    `the next run ${runTask.id} should end success, ended: ${runTask.status}`
  )
  const healthChecks = flattenTask(runTask).filter(task => task.properties?.name === 'health check')
  assert(
    healthChecks.length > 0 && healthChecks.every(task => task.status === 'success'),
    `the next run ${runTask.id} should have a successful health check, has: ${healthChecks.map(task => task.status).join(', ') || 'none'}`
  )
}

/**
 * Asserts that a run finished the merge which a level 2 abort stopped in the previous run: it does so in the clean
 * before its transfer. A merge after its transfer is the one of its own retention.
 *
 * @param {Object} runTask - The ended run task
 */
export function assertStoppedMergeFinished(runTask) {
  const subtasks = flattenTask(runTask)
  const transferStart = Math.min(
    ...subtasks.filter(task => task.properties?.name === 'transfer').map(task => task.start)
  )
  const merges = subtasks.filter(task => task.properties?.name === 'merge' && task.start < transferStart)
  assert(
    merges.length > 0 && merges.every(task => task.status === 'success'),
    `the next run ${runTask.id} should finish the stopped merge before its transfer, merges before it: ${merges.map(task => task.status).join(', ') || 'none'}`
  )
}

/**
 * Logs the runs of a scenario, with their subtasks, and the latest backup log of their jobs, so that a failed check can
 * be understood from the log of the suite. Never throws.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {{jobId: string, runTaskId?: string, actionTaskId?: string}[]} runs - In the order of their start, without
 *   `runTaskId` for a run that failed to start, or whose run task did not show up in time (`actionTaskId` is then set)
 * @returns {Promise<void>}
 */
export async function logRuns(dispatchClient, runs) {
  const read = promise => promise.then(JSON.stringify, error => `unavailable: ${error.message}`)
  for (const { jobId, runTaskId, actionTaskId } of runs) {
    log.warn('Run of the failed scenario', {
      jobId,
      runTaskId,
      actionTaskId,
      runTask: runTaskId === undefined ? 'not found' : await read(dispatchClient.task.details(runTaskId)),
    })
  }
  for (const jobId of new Set(runs.map(run => run.jobId))) {
    log.warn('Latest backup log of a job of the failed scenario', {
      jobId,
      backupLog: await read(dispatchClient.backupLog.getLatestForJob(jobId)),
    })
  }
}

/**
 * Stops the runs that a failed check leaves pending, so that the next scenarios, on the same VMs, do not count their
 * objects: a level 1 abort, which cleans up, then a wait for their end. Never throws.
 *
 * @param {import('../client/dispatchClient.js').DispatchClient} dispatchClient
 * @param {{runTaskId?: string, actionTaskId?: string}[]} runs - A run without `runTaskId` is stopped through the task of
 *   its "run schedule" action, which passes its abort on to the run and ends with it
 * @param {Object} options
 * @param {number} options.timeout - Milliseconds after which to stop waiting, for all the runs
 * @returns {Promise<void>}
 */
export async function stopRuns(dispatchClient, runs, { timeout }) {
  const signal = AbortSignal.timeout(timeout)
  await Promise.all(
    runs.map(async ({ runTaskId, actionTaskId }) => {
      const taskId = runTaskId ?? actionTaskId
      if (taskId === undefined) {
        return
      }
      try {
        if ((await dispatchClient.task.details(taskId)).status === 'pending') {
          await dispatchClient.task.abort(taskId)
          await dispatchClient.task.wait(taskId, { signal })
        }
      } catch (error) {
        log.warn('Could not stop a run of the failed scenario', { taskId, error })
      }
    })
  )
}
