import { useBackupJobMirrorVms } from '@/modules/backup-job/composables/use-backup-job-mirror-vms.composable.ts'
import type { BackupJobMode } from '@/modules/backup-job/form/use-backup-job-source-form.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { BACKUP_JOB_WEB_VM } from '@/test/backup-job-fixtures.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { createVm } from '@/test/create-vm.ts'
import {
  mockXoVmBackupArchiveCollection,
  vmBackupArchiveCollectionMock,
} from '@/test/mock-xo-vm-backup-archive-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { VM_POWER_STATE } from '@vates/types'

mockXoVmBackupArchiveCollection()

mockXoVmCollection()

const BR_ID = 'br-1' as FrontXoBackupRepository['id']

const DB_VM = createVm({ id: 'vm-db' as FrontXoVm['id'], name_label: 'Database', tags: [] })

beforeEach(() => {
  vmBackupArchiveCollectionMock.reset()
  vmCollectionMock.reset()
})

function mountMirrorVms({
  backupRepositoryId = BR_ID,
  mode = 'delta',
}: {
  backupRepositoryId?: FrontXoBackupRepository['id'] | null
  mode?: BackupJobMode
} = {}) {
  return mountComposable(() => useBackupJobMirrorVms(backupRepositoryId ?? undefined, mode, true)).wrapper.vm
}

describe('mirrorVms', () => {
  it('lists each backed up VM once, with its backup count and its last backup date', () => {
    vmBackupArchiveCollectionMock.backupArchives.value = [
      createVmBackupArchive(BACKUP_JOB_WEB_VM, 'delta', 1000),
      createVmBackupArchive(BACKUP_JOB_WEB_VM, 'delta', 3000),
    ]

    expect(mountMirrorVms().mirrorVms).toEqual([
      {
        id: BACKUP_JOB_WEB_VM.id,
        name_label: 'Web server',
        tags: ['prod'],
        powerState: undefined,
        backupCount: 2,
        lastBackupDate: 3000,
      },
    ])
  })

  it('keeps the backups of the mode of the job only', () => {
    vmBackupArchiveCollectionMock.backupArchives.value = [
      createVmBackupArchive(BACKUP_JOB_WEB_VM, 'delta', 1000),
      createVmBackupArchive(DB_VM, 'full', 2000),
    ]

    expect(mountMirrorVms({ mode: 'full' }).mirrorVms.map(vm => vm.id)).toEqual([DB_VM.id])
  })

  it('gives the power state of a VM still existing', () => {
    vmBackupArchiveCollectionMock.backupArchives.value = [createVmBackupArchive(BACKUP_JOB_WEB_VM, 'delta', 1000)]
    vmCollectionMock.vms.value = [{ ...BACKUP_JOB_WEB_VM, power_state: VM_POWER_STATE.HALTED }]

    expect(mountMirrorVms().mirrorVms[0].powerState).toBe(VM_POWER_STATE.HALTED)
  })
})

describe('areMirrorVmsReady', () => {
  it('is ready without source backup repository', () => {
    vmBackupArchiveCollectionMock.areBackupArchivesReady.value = false

    expect(mountMirrorVms({ backupRepositoryId: null }).areMirrorVmsReady).toBe(true)
  })

  it('waits for the backups of the source backup repository', () => {
    vmBackupArchiveCollectionMock.areBackupArchivesReady.value = false

    expect(mountMirrorVms().areMirrorVmsReady).toBe(false)
  })
})
