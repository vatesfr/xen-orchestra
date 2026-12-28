import assert from 'node:assert'
import { after, before, describe, it } from 'node:test'
import { createLogger } from '@xen-orchestra/log'

import { backupConfig } from '../backup.config.js'
import { generateBackupJobName, getDefaultSchedule, getRequiredEnv, getScheduleKey, waitUntil } from '../utils/index.js'
import { assertBackupSuccess, assertRepositoryMatchesConfig } from '../utils/backupUtils.js'
import { liveMountId, liveMountSrIds, OC_LIVE_MOUNT } from '../utils/liveMountUtils.js'
import { setup, teardown } from './setup.js'

const log = createLogger('qa:backup:live-mount-proxy')

// name label of the disk added to the test VM: the one live mounted by every test of this file
const LIVE_MOUNTED_DISK = 'qa-live-mount-proxy-disk'

// small: every backup run transfers it
const EXTRA_DISK_SIZE = 128 * 1024 * 1024

// a mount which fails on the host side (SR.probe, PBD.plug) can take a few minutes to report it
const MOUNT_TIMEOUT = 10 * 60_000

const PROXY_ID = process.env.PROXY_ID

// set when the proxy under test is configured so that every mount fails, e.g. with an iSCSI
// address the host cannot reach: the tests then check how the failure is reported instead
const EXPECTED_ERROR =
  process.env.LIVE_MOUNT_EXPECTED_ERROR === undefined ? undefined : new RegExp(process.env.LIVE_MOUNT_EXPECTED_ERROR)

// the bug this file was written for: a failing `dispose` used to replace the error of the mount
const DISPOSE_BUG = /_dispose/

/**
 * Live mount of a disk of a backup archive held by a backup repository linked to a proxy.
 *
 * XO cannot read such a repository: the proxy serves the LUN itself, both for a direct mount
 * (`mount_live_disk`) and during a restore, which runs entirely on the proxy. Either way XO only
 * sees what the proxy reports: these tests check that the mount lands on the host, that it is
 * released on unmount, and that a failed mount reports the error of the mount, in the restore log
 * as in the API answer, rather than an error of its own cleanup.
 */
describe(
  'Live mount of a backup disk served by a proxy',
  { skip: PROXY_ID === undefined && 'PROXY_ID is not set', timeout: 60 * 60_000 },
  () => {
    let dispatchClient
    let tracker
    let vm
    let backupRepository
    let createdBackupRepository = false

    // the delta backup every mount of this file reads from
    let backup
    // SR the restored VM lands on, and host the live mounts are attached to
    let targetSrId
    let hostId
    // a host of another pool, when XO is connected to one: it cannot serve a mount of this restore
    let foreignHostId

    before(async () => {
      let vms
      ;({ dispatchClient, tracker, vms } = await setup())
      vm = vms[0]

      const vdis = await dispatchClient.vdi.getVdisForVm(vm.uuid)
      assert(vdis.length > 0, 'The test VM must have at least one disk')
      targetSrId = vdis[0].SR

      await dispatchClient.xoClient.call('disk.create', {
        name: LIVE_MOUNTED_DISK,
        size: EXTRA_DISK_SIZE,
        sr: targetSrId,
        vm: vm.uuid,
      })
      ;({ hostId, foreignHostId } = await resolveHosts(dispatchClient, vm.uuid))

      backupRepository = await getProxyBackupRepository(dispatchClient)
      createdBackupRepository = backupRepository.created

      const name = generateBackupJobName()
      const schedule = getDefaultSchedule()
      const config = backupConfig(name, schedule, vm, backupRepository)
      config.mode = 'delta'
      // a job writing to a repository linked to a proxy runs on that proxy
      config.proxy = PROXY_ID

      const backupJobId = await dispatchClient.backup.createBackupJob(config)
      const backupJob = await dispatchClient.backup.details(backupJobId)
      tracker.trackResource('backupJob', backupJobId, { name, mode: 'delta' })

      const scheduleKey = getScheduleKey(backupJob)
      assert(scheduleKey, 'Schedule key is required to run the backup job')
      tracker.trackResource('schedule', scheduleKey, { name, backupJobId })

      // first run → full, second run → delta, so the mount reads a real chain
      for (let i = 0; i < 2; i++) {
        const result = await dispatchClient.backup.runJobAndGetLog(backupJobId, scheduleKey)
        assertBackupSuccess(result, `Backup run ${i + 1}/2`)
      }

      // listed through the proxy, the only one able to read the repository
      const backupsByRemoteAndVm = await dispatchClient.xoClient.call('backupNg.listVmBackups', {
        remotes: [backupRepository.id],
      })
      const vmBackups = backupsByRemoteAndVm[backupRepository.id]?.[vm.uuid] ?? []
      backup = [...vmBackups].sort((a, b) => a.timestamp - b.timestamp).at(-1)

      assert.strictEqual(backup?.mode, 'delta', 'The latest backup should be an incremental one')
      assert(
        backup.disks.some(disk => disk.name === LIVE_MOUNTED_DISK),
        'The extra disk should be in the backup'
      )

      log.info('Backup to mount', {
        backupId: backup.id,
        expectedError: EXPECTED_ERROR?.source,
        foreignHostId,
        hostId,
        proxyId: PROXY_ID,
        targetSrId,
      })
    })

    after(async () => {
      // a mount holds the SR its VDI lives on: release whatever a failing test left behind, before
      // the tracked resources are destroyed
      await unmountAll(dispatchClient, backup?.id)

      // the backups of this run are only readable through the proxy: delete them while the
      // repository is still linked to it, the generic cleanup only knows the default repository
      if (backup !== undefined) {
        try {
          const backupsByRemoteAndVm = await dispatchClient.xoClient.call('backupNg.listVmBackups', {
            remotes: [backupRepository.id],
          })
          const ids = Object.values(backupsByRemoteAndVm[backupRepository.id] ?? {})
            .flat()
            .filter(candidate => candidate.vm?.uuid === vm.uuid)
            .map(candidate => candidate.id)
          if (ids.length !== 0) {
            await dispatchClient.backup.deleteVmBackups(ids)
          }
        } catch (error) {
          log.warn('Failed to delete the backups of the test VM', { error })
        }
      }
      if (createdBackupRepository) {
        try {
          await dispatchClient.backupRepository.delete(backupRepository.id)
        } catch (error) {
          log.warn('Failed to delete the proxy backup repository', { error, id: backupRepository.id })
        }
      }
      // last: it closes the client
      await teardown(dispatchClient, tracker)
    })

    // `mapVdisSrs` live mounting only the extra disk: nothing is copied, so a restore is cheap
    function liveMountOnly(host) {
      return Object.fromEntries(
        backup.disks.map(({ name, uuid }) => [
          uuid,
          name === LIVE_MOUNTED_DISK ? { type: 'live-mount', host } : { type: 'ignore' },
        ])
      )
    }

    async function restoreLog(since) {
      // the restore log is written as the proxy streams it, and consolidated lazily
      return waitUntil(
        async () => {
          const logs = await dispatchClient.xoClient.call('backupNg.getLogs', {
            _forceRefresh: true,
            after: since - 1,
            message: 'restore',
          })
          // a restore run by a proxy names the backup by its path on the repository, not by its XO id
          const matching = Object.values(logs)
            .filter(entry => {
              const backupId = entry.data?.backupId ?? entry.properties?.backupId
              return backupId !== undefined && backup.id.endsWith(backupId) && entry.status !== 'pending'
            })
            .sort((a, b) => b.start - a.start)
          return matching.length !== 0 && matching[0]
        },
        2000,
        60_000
      )
    }

    async function srOfMount(srUuid) {
      return dispatchClient.restApiClient.get(
        `/rest/v0/srs/${srUuid}?fields=SR_type,other_config,$container,name_label`
      )
    }

    async function waitUnmounted(srId) {
      await waitUntil(async () => !(await liveMountSrIds(dispatchClient)).includes(srId), 1000, 120_000)
    }

    describe(
      'when the host reaches the proxy',
      { skip: EXPECTED_ERROR !== undefined && 'LIVE_MOUNT_EXPECTED_ERROR is set' },
      () => {
        it('serves a disk read only on the host, and releases it on unmount', { timeout: MOUNT_TIMEOUT }, async () => {
          const disk = backup.disks.find(candidate => candidate.name === LIVE_MOUNTED_DISK)
          const mount = await dispatchClient.backup.mountLiveDisk(backup.id, disk.id, hostId)
          log.info('Mounted through the proxy', { mount })

          try {
            const sr = await srOfMount(mount.srUuid)
            assert.strictEqual(sr.SR_type, 'iscsi', 'A live mount is served by a raw LUN iSCSI SR')
            assert.strictEqual(sr.other_config[OC_LIVE_MOUNT], mount.id, 'The SR should carry the id of its mount')
            assert.strictEqual(sr.$container, hostId, 'The SR should be attached to the requested host')
          } finally {
            // the unmount is what calls `release` on the proxy: it used to throw on an unbound `dispose`
            await dispatchClient.backup.unmountLiveDisk(backup.id, mount.id)
          }
          await waitUnmounted(mount.srUuid)
        })

        it(
          'restores a VM whose disk is live mounted by the proxy, and reports it in the restore log',
          { timeout: MOUNT_TIMEOUT },
          async () => {
            const since = Date.now()
            const restoredVmId = await dispatchClient.backup.importVmBackup(backup.id, targetSrId, {
              mapVdisSrs: liveMountOnly(hostId),
            })
            tracker.trackResource('vm', restoredVmId, { name: 'restored VM', backupId: backup.id })

            // nothing is copied, XO may not see the disk of the VM yet when the restore returns
            const vdis = await waitUntil(
              async () => {
                const restoredVdis = await dispatchClient.vdi.getVdisForVm(restoredVmId)
                return restoredVdis.length !== 0 && restoredVdis
              },
              1000,
              30_000
            )
            assert.strictEqual(vdis.length, 1, 'Only the live mounted disk should have been restored')
            const sr = await srOfMount(vdis[0].SR)
            assert.strictEqual(sr.SR_type, 'iscsi')
            assert.strictEqual(sr.$container, hostId)

            const entry = await restoreLog(since)
            assert.strictEqual(
              entry.status,
              'success',
              `The restore log should be a success: ${JSON.stringify(entry.result)}`
            )

            // deleting the disk releases the mount, through the proxy
            await dispatchClient.vm.delete(restoredVmId, { deleteDisks: true })
            await waitUnmounted(vdis[0].SR)
          }
        )

        it(
          'reports the XAPI error of a host which does not belong to the pool of the restore',
          { timeout: MOUNT_TIMEOUT },
          async t => {
            if (foreignHostId === undefined) {
              return t.skip('XO is connected to a single pool')
            }
            const before = await liveMountSrIds(dispatchClient)
            const since = Date.now()

            await assert.rejects(
              () =>
                dispatchClient.backup.importVmBackup(backup.id, targetSrId, {
                  mapVdisSrs: liveMountOnly(foreignHostId),
                }),
              /does not belong to the pool the VM is restored to/
            )

            const entry = await restoreLog(since)
            assert.strictEqual(entry.status, 'failure')
            assert.match(entry.result?.message ?? '', /does not belong to the pool the VM is restored to/)
            assert.deepStrictEqual(await liveMountSrIds(dispatchClient), before, 'No mount should be left behind')
          }
        )
      }
    )

    describe(
      'when the mount cannot succeed',
      { skip: EXPECTED_ERROR === undefined && 'LIVE_MOUNT_EXPECTED_ERROR is not set' },
      () => {
        it(
          'fails a direct mount with the error of the mount, and leaves nothing behind',
          { timeout: MOUNT_TIMEOUT },
          async () => {
            const before = await liveMountSrIds(dispatchClient)
            const disk = backup.disks.find(candidate => candidate.name === LIVE_MOUNTED_DISK)

            await assert.rejects(
              () => dispatchClient.backup.mountLiveDisk(backup.id, disk.id, hostId),
              error => {
                // a REST error keeps the body, where XO puts the message of the proxy
                const reported = `${error.message}\n${error.body ?? ''}`
                log.info('Direct mount failed', { reported })
                assert.doesNotMatch(reported, DISPOSE_BUG, 'The cleanup of the mount must not hide its error')
                assert.match(reported, EXPECTED_ERROR)
                return true
              }
            )

            assert.deepStrictEqual(await liveMountSrIds(dispatchClient), before, 'No mount should be left behind')
          }
        )

        it(
          'fails a restore with the error of the mount, which the restore log reports',
          { timeout: MOUNT_TIMEOUT },
          async () => {
            const before = await liveMountSrIds(dispatchClient)
            const vmsBefore = (await dispatchClient.vm.list()).length
            const since = Date.now()

            await assert.rejects(
              () => dispatchClient.backup.importVmBackup(backup.id, targetSrId, { mapVdisSrs: liveMountOnly(hostId) }),
              error => {
                log.info('Restore failed', { message: error.message })
                assert.doesNotMatch(error.message, DISPOSE_BUG, 'The cleanup of the mount must not hide its error')
                assert.match(error.message, EXPECTED_ERROR)
                return true
              }
            )

            const entry = await restoreLog(since)
            log.info('Restore log', { id: entry.id, status: entry.status, result: entry.result })
            assert.strictEqual(entry.status, 'failure')
            assert.doesNotMatch(entry.result?.message ?? '', DISPOSE_BUG)
            assert.match(entry.result?.message ?? '', EXPECTED_ERROR)

            assert.deepStrictEqual(await liveMountSrIds(dispatchClient), before, 'No mount should be left behind')
            // the disks are mounted before the VM is created: a failed mount leaves no VM
            assert.strictEqual((await dispatchClient.vm.list()).length, vmsBefore, 'No VM should be left behind')
          }
        )
      }
    )
  }
)

/**
 * The backup repository the proxy serves: `PROXY_BACKUP_REPOSITORY_NAME` linked to `PROXY_ID`, at
 * `PROXY_BACKUP_REPOSITORY_URL`, created when missing. `created` tells whether to delete it.
 */
async function getProxyBackupRepository(dispatchClient) {
  const url = getRequiredEnv('PROXY_BACKUP_REPOSITORY_URL')
  const name = process.env.PROXY_BACKUP_REPOSITORY_NAME ?? 'QA proxy live mount'

  let backupRepository = await dispatchClient.backupRepository.get({ name })
  if (backupRepository) {
    assertRepositoryMatchesConfig(backupRepository, url)
    assert.strictEqual(
      backupRepository.proxy,
      PROXY_ID,
      `The backup repository ${name} must be linked to the proxy ${PROXY_ID}`
    )
    return { ...backupRepository, created: false }
  }

  const id = await dispatchClient.backupRepository.create(name, { url, proxy: PROXY_ID })
  backupRepository = await dispatchClient.backupRepository.get({ id })
  assert(backupRepository, `Failed to retrieve the created backup repository ${id}`)
  return { ...backupRepository, created: true }
}

/** host the live mounts are attached to (the one running the test VM), and one of another pool */
async function resolveHosts(dispatchClient, vmUuid) {
  const { $container, $pool } = await dispatchClient.restApiClient.get(`/rest/v0/vms/${vmUuid}?fields=$container,$pool`)
  const hosts = await dispatchClient.restApiClient.get('/rest/v0/hosts?fields=id,$pool,power_state')

  const host =
    hosts.find(candidate => candidate.id === $container) ?? hosts.find(candidate => candidate.$pool === $pool)
  assert(host !== undefined, 'A host is required to live mount a disk')
  const foreignHost = hosts.find(candidate => candidate.$pool !== $pool && candidate.power_state === 'Running')
  return { hostId: host.id, foreignHostId: foreignHost?.id }
}

async function unmountAll(dispatchClient, archiveId) {
  if (archiveId === undefined) {
    return
  }
  for (const srId of await liveMountSrIds(dispatchClient)) {
    try {
      await dispatchClient.backup.unmountLiveDisk(archiveId, await liveMountId(dispatchClient, srId))
    } catch (error) {
      log.warn('Failed to release a live mount', { error, srId })
    }
  }
}
