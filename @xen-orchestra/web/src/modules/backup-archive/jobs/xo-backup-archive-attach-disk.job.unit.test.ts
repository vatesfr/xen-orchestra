import {
  useXoBackupArchiveAttachDiskJob,
  type VmBackupArchiveAttachDiskPayload,
} from '@/modules/backup-archive/jobs/xo-backup-archive-attach-disk.job.ts'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { t } from '@/test/i18n.ts'
import { itCannotRun, itRejectsWithRequestError } from '@/test/job-cases.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'

const post = mockedExport(fetchPost)

const { monitorTask } = taskUtilsMock

// The task collection would open an SSE subscription
mockXoTaskUtils()

const VDI_UUID = 'live-mounted-vdi-1'

const backupArchive = createVmBackupArchive({
  id: 'br-1/xo-vm-backups/vm-1/20250801T080832Z.json' as FrontXoVmBackupArchive['id'],
})

const MOUNT_LIVE_DISK_URL = `backup-archives/${encodeURIComponent(backupArchive.id)}/actions/mount_live_disk`

const payload: VmBackupArchiveAttachDiskPayload = {
  diskId: 'disk-1',
  hostId: 'host-1' as FrontXoHost['id'],
  vmId: 'vm-2' as FrontXoVm['id'],
  userdevice: '2',
}

beforeEach(() => {
  taskUtilsMock.reset()

  post.mockImplementation(async (url: string) => (url === 'vbds' ? { id: 'vbd-1' } : { taskId: `task-of-${url}` }))

  monitorTask.mockResolvedValue({ vdiUuid: VDI_UUID })
})

function mountAttachDiskJob(attachDiskPayload: VmBackupArchiveAttachDiskPayload | undefined) {
  return mountComposable(() => useXoBackupArchiveAttachDiskJob(() => backupArchive, () => attachDiskPayload))
    .wrapper.vm
}

describe('run', () => {
  it('live mounts the disk on the host, then attaches it read-only to the VM', async () => {
    await expect(mountAttachDiskJob(payload).run()).resolves.toBe('vbd-1')

    expect(post.mock.calls).toEqual([
      [MOUNT_LIVE_DISK_URL, { diskId: payload.diskId, hostId: payload.hostId }],
      ['vbds', { VM: payload.vmId, VDI: VDI_UUID, mode: 'RO', bootable: false, userdevice: payload.userdevice }],
    ])
    expect(monitorTask.mock.calls).toEqual([[`task-of-${MOUNT_LIVE_DISK_URL}`]])
  })

  itRejectsWithRequestError('rejects without attaching the disk when the live mount fails', {
    request: monitorTask,
    errorMessage: 'Live mount failed',
    run: () => mountAttachDiskJob(payload).run(),
    expectAfter: () => expect(post.mock.calls.map(([url]) => url)).toEqual([MOUNT_LIVE_DISK_URL]),
  })
})

describe('validate', () => {
  it('can run with a payload', () => {
    expect(mountAttachDiskJob(payload).canRun).toBe(true)
  })

  itCannotRun([
    {
      name: 'cannot run without payload',
      mountJob: () => mountAttachDiskJob(undefined),
      errorMessage: t('job:arg:missing-payload'),
    },
  ])
})

describe('isRestricted', () => {
  it('is not set for an admin', () => {
    const job = mountAttachDiskJob(payload)

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user who is not an admin', () => {
    currentUserMock.logInUser()

    const job = mountAttachDiskJob(payload)

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })
})
