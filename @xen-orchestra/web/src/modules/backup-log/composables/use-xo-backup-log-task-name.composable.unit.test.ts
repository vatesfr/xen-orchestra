import { useXoBackupLogTaskName } from '@/modules/backup-log/composables/use-xo-backup-log-task-name.composable.ts'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import {
  createBackupLogBrTask,
  createBackupLogSrTask,
  createBackupLogTask,
  createBackupLogVmTask,
} from '@/test/create-backup-log.ts'
import { createBr } from '@/test/create-br.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVm } from '@/test/create-vm.ts'
import { t } from '@/test/i18n.ts'
import {
  backupRepositoryCollectionMock,
  mockXoBackupRepositoryCollection,
} from '@/test/mock-xo-backup-repository-collection.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { toNamedRows } from '@core-test/named-rows.ts'

mockXoVmCollection()

mockXoCollections('sr')

mockXoBackupRepositoryCollection()

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  backupRepositoryCollectionMock.reset()
})

function mountTaskName() {
  return mountComposable(() => useXoBackupLogTaskName()).wrapper.vm
}

// A task on an object known once seeded, the page it links to, and the names of its tests
type ObjectTaskCase = {
  named: string
  unknown: string
  id: string
  createTask: () => ReturnType<typeof createBackupLogTask>
  seed: () => void
  page: string
}

const OBJECT_TASKS: ObjectTaskCase[] = [
  {
    named: 'gives the name of the VM with a link to its dashboard',
    unknown: 'gives the VM id, without a link, for an unknown VM without a saved name',
    id: 'vm-1',
    createTask: () => createBackupLogVmTask('vm-1'),
    seed: () => (vmCollectionMock.vms.value = [createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'My object' })]),
    page: '/vm/[id]/dashboard',
  },
  {
    named: 'gives the name of the SR with a link to its page',
    unknown: 'gives the SR id, without a link, for an unknown SR',
    id: 'sr-1',
    createTask: () => createBackupLogSrTask('sr-1'),
    seed: () => (xoCollectionsMock.srs.value = [createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'My object' })]),
    page: '/sr/[id]/general',
  },
  {
    named: 'gives the name of the backup repository with a link to its page',
    unknown: 'gives the backup repository id, without a link, for an unknown backup repository',
    id: 'br-1',
    createTask: () => createBackupLogBrTask('br-1'),
    seed: () =>
      (backupRepositoryCollectionMock.backupRepositories.value = [
        createBr({ id: 'br-1' as FrontXoBackupRepository['id'], name: 'My object' }),
      ]),
    page: '/admin/backup-repository/[id]/general',
  },
]

describe('getTaskName', () => {
  it.each(toNamedRows(OBJECT_TASKS, 'named'))('%s', (_, { createTask, seed, id, page }) => {
    seed()

    expect(mountTaskName().getTaskName(createTask())).toEqual({ name: 'My object', to: { name: page, params: { id } } })
  })

  it('gives the VM name saved in the log, without a link, for a VM that no longer exists', () => {
    const task = createBackupLogTask({ data: { type: 'VM', id: 'vm-1', name_label: 'Deleted VM' } })

    expect(mountTaskName().getTaskName(task)).toEqual({ name: 'Deleted VM' })
  })

  it.each(toNamedRows(OBJECT_TASKS, 'unknown'))('%s', (_, { createTask, id }) => {
    expect(mountTaskName().getTaskName(createTask())).toEqual({ name: id })
  })

  it.each([
    ['snapshot', 'snapshot'],
    ['transfer', 'transfer'],
    ['merge', 'merge'],
    ['health check', 'health-check'],
  ])('translates the "%s" step', (message, key) => {
    expect(mountTaskName().getTaskName(createBackupLogTask({ message }))).toEqual({ name: t(key) })
  })

  it('gives the message of any other step as is', () => {
    expect(mountTaskName().getTaskName(createBackupLogTask({ message: 'clean-vm' }))).toEqual({ name: 'clean-vm' })
  })
})
