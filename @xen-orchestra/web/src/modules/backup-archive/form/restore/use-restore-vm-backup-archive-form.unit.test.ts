import { useRestoreVmBackupArchiveAttachDiskForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-attach-disk-form.ts'
import { useRestoreVmBackupArchiveCopyForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-copy-form.ts'
import { useRestoreVmBackupArchiveDownloadFilesForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-download-files-form.ts'
import { useRestoreVmBackupArchiveExportDiskForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-export-disk-form.ts'
import { useRestoreVmBackupArchiveExportVmForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-export-vm-form.ts'
import {
  useRestoreVmBackupArchiveForm,
  type VmBackupArchiveRestoreType,
} from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-form.ts'
import { useRestoreVmBackupArchiveLiveForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-live-form.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import type { AnyPrivilege } from '@xen-orchestra/acl'

// The forms of the restore types read collections, which would open an SSE subscription: the restore type cards
// do not depend on them
const restoreTypeForms = [
  useRestoreVmBackupArchiveCopyForm,
  useRestoreVmBackupArchiveLiveForm,
  useRestoreVmBackupArchiveAttachDiskForm,
  useRestoreVmBackupArchiveDownloadFilesForm,
  useRestoreVmBackupArchiveExportDiskForm,
  useRestoreVmBackupArchiveExportVmForm,
].map(form => mockedExport(form))

beforeEach(() => {
  restoreTypeForms.forEach(form => form.mockReturnValue({ validate: vi.fn() }))
})

const restoreVmPrivileges = [
  createPrivilege({ resource: 'backup-archive', action: 'restore:vm' }),
  createPrivilege({ resource: 'sr', action: 'import:vm' }),
]

const mountPrivilege = createPrivilege({ resource: 'backup-archive', action: 'mount' })

// The disabled reason of each restore type card, `undefined` for an enabled one
function getDisabledReasons(backupArchive = createVmBackupArchive()) {
  const { bindings } = mountComposable(() => useRestoreVmBackupArchiveForm(backupArchive)).wrapper.vm

  return Object.fromEntries(
    bindings.restoreType.groups
      .flatMap(group => group.options)
      .map(option => [option.value, option.disabled ? option.disabledReason : undefined])
  ) as Record<VmBackupArchiveRestoreType, string | undefined>
}

function expectRestrictedTypes(restrictedTypes: VmBackupArchiveRestoreType[]) {
  const disabledReasons = getDisabledReasons()

  expect(
    Object.keys(disabledReasons).filter(type => disabledReasons[type as VmBackupArchiveRestoreType] !== undefined)
  ).toEqual(restrictedTypes)

  for (const type of restrictedTypes) {
    expect(disabledReasons[type]).toBe(t('permission-required'))
  }
}

describe('restore type cards', () => {
  it('are all enabled for an admin', () => {
    expectRestrictedTypes([])
  })

  it.each<{ name: string; privileges: AnyPrivilege[]; restrictedTypes: VmBackupArchiveRestoreType[] }>([
    {
      name: 'without any privilege',
      privileges: [],
      restrictedTypes: ['copy', 'live', 'attach-disk', 'download-files'],
    },
    {
      name: 'allowed to restore the VM',
      privileges: restoreVmPrivileges,
      restrictedTypes: ['live', 'attach-disk', 'download-files'],
    },
    {
      name: 'allowed to mount the backup archive',
      privileges: [mountPrivilege],
      restrictedTypes: ['copy', 'live', 'attach-disk'],
    },
  ])('need a permission for a user $name', ({ privileges, restrictedTypes }) => {
    currentUserMock.logInUser(privileges)

    expectRestrictedTypes(restrictedTypes)
  })

  it('need an incremental restore point for the types a full backup cannot do', () => {
    const disabledReasons = getDisabledReasons(createVmBackupArchive({ mode: 'full' }))

    expect(disabledReasons).toEqual({
      copy: undefined,
      live: t('needs-an-incremental-restore-point'),
      'attach-disk': t('needs-an-incremental-restore-point'),
      'download-files': t('needs-an-incremental-restore-point'),
      'export-disk': t('needs-an-incremental-restore-point'),
      'export-vm': undefined,
    })
  })

  it('give the missing permission first, for a full backup', () => {
    currentUserMock.logInUser()

    expect(getDisabledReasons(createVmBackupArchive({ mode: 'full' }))['download-files']).toBe(
      t('permission-required')
    )
  })
})
