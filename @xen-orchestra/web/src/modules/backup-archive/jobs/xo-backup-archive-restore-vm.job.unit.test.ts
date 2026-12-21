import {
  useXoBackupArchiveRestoreVmJob,
  type VmBackupArchiveRestoreVmPayload,
} from '@/modules/backup-archive/jobs/xo-backup-archive-restore-vm.job.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { answerPostsWithTask, mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

const VM_ID = 'restored-vm-1'

const backupArchive = createVmBackupArchive({
  id: 'br-1/xo-vm-backups/vm-1/20250801T080832Z.json' as FrontXoVmBackupArchive['id'],
})

const RESTORE_VM_URL = `backup-archives/${encodeURIComponent(backupArchive.id)}/actions/restore_vm`

const START_VM_URL = `vms/${VM_ID}/actions/start`

function createPayload(startVm = false): VmBackupArchiveRestoreVmPayload {
  return {
    body: { srId: 'sr-1' as FrontXoSr['id'], newMacAddresses: false },
    startVm,
  }
}

beforeEach(() => {
  taskUtilsMock.reset()

  answerPostsWithTask(post)

  monitorTask.mockImplementation(async (taskId: string) =>
    taskId === `task-of-${RESTORE_VM_URL}` ? { id: VM_ID } : undefined
  )
})

function mountRestoreVmJob({
  archive,
  payload,
}: {
  archive: FrontXoVmBackupArchive | undefined
  payload: VmBackupArchiveRestoreVmPayload | undefined
}) {
  return mountComposable(() => useXoBackupArchiveRestoreVmJob(() => archive, () => payload)).wrapper.vm
}

describe('run', () => {
  it('restores the VM with the body of the payload, then returns its id', async () => {
    const payload = createPayload()

    await expect(mountRestoreVmJob({ archive: backupArchive, payload }).run()).resolves.toBe(VM_ID)

    expect(post.mock.calls).toEqual([[RESTORE_VM_URL, payload.body]])
    expect(monitorTask.mock.calls).toEqual([[`task-of-${RESTORE_VM_URL}`]])
  })

  it('starts the restored VM once restored, when asked to', async () => {
    await mountRestoreVmJob({ archive: backupArchive, payload: createPayload(true) }).run()

    expect(post.mock.calls.map(([url]) => url)).toEqual([RESTORE_VM_URL, START_VM_URL])
    expect(monitorTask.mock.calls).toEqual([[`task-of-${RESTORE_VM_URL}`], [`task-of-${START_VM_URL}`]])
  })

  itRejectsWithRequestError('rejects without starting the VM when the restore fails', {
    request: monitorTask,
    errorMessage: 'Restore failed',
    run: () => mountRestoreVmJob({ archive: backupArchive, payload: createPayload(true) }).run(),
    expectAfter: () => expect(post.mock.calls.map(([url]) => url)).toEqual([RESTORE_VM_URL]),
  })
})

describe('validate', () => {
  it('can run with a backup archive and a payload', () => {
    expect(mountRestoreVmJob({ archive: backupArchive, payload: createPayload() }).canRun).toBe(true)
  })

  itCannotRun([
    {
      name: 'cannot run without backup archive',
      mountJob: () => mountRestoreVmJob({ archive: undefined, payload: createPayload() }),
      errorMessage: t('job:backup-archive-restore-vm:missing-backup-archive'),
    },
    {
      name: 'cannot run without payload',
      mountJob: () => mountRestoreVmJob({ archive: backupArchive, payload: undefined }),
      errorMessage: t('job:arg:missing-payload'),
    },
  ])
})

describe('isRestricted', () => {
  const restoreVmPrivilege = createPrivilege({ resource: 'backup-archive', action: 'restore:vm' })

  const importVmPrivilege = createPrivilege({ resource: 'sr', action: 'import:vm' })

  it('is not set for a user allowed to restore the backup archive and to import a VM on an SR', () => {
    currentUserMock.logInUser([restoreVmPrivilege, importVmPrivilege])

    const job = mountRestoreVmJob({ archive: backupArchive, payload: createPayload() })

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user without the privilege to restore the backup archive', () => {
    currentUserMock.logInUser([importVmPrivilege])

    const job = mountRestoreVmJob({ archive: backupArchive, payload: createPayload() })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is set for a user without the privilege to import a VM on any SR', () => {
    currentUserMock.logInUser([restoreVmPrivilege])

    const job = mountRestoreVmJob({ archive: backupArchive, payload: createPayload() })

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})
