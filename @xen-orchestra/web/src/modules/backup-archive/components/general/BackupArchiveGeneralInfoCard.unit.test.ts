import BackupArchiveGeneralInfoCard from '@/modules/backup-archive/components/general/BackupArchiveGeneralInfoCard.vue'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { createVm } from '@/test/create-vm.ts'
import { findCopiedValues, findLabelledValues, findRowLabels, findTags } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'

const job = ref<{ id: string; name?: string }>()

const br = ref<FrontXoBackupRepository>()

mockXoVmCollection()

mockXoRoutes()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({
    useGetBackupJobById: () => computed(() => job.value),
  })) as unknown as typeof useXoBackupJobCollection,
}))

mockModule(import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'), () => ({
  useXoBackupRepositoryCollection: (() => ({
    useGetBackupRepositoryById: () => computed(() => br.value),
  })) as unknown as typeof useXoBackupRepositoryCollection,
}))

beforeEach(() => {
  vmCollectionMock.reset()
  job.value = undefined
  br.value = undefined
})

function mountCard(backupArchive: FrontXoBackupArchive) {
  return mount(BackupArchiveGeneralInfoCard, {
    props: { backupArchive },
    global: createGlobalTestConfig(),
  })
}

describe('VM archive', () => {
  it('shows the information kept in the archive when its VM, job and BR are no longer in XO', () => {
    const backupArchive = createVmBackupArchive()

    expect(findRowLabels(mountCard(backupArchive))).toEqual([
      t('uuid'),
      t('date'),
      t('vm'),
      t('job'),
      t('br'),
      t('type'),
      t('tags'),
    ])
    expect(findLabelledValues(mountCard(backupArchive))).toEqual({
      [t('uuid')]: 'vm-backup-archive-123',
      [t('date')]: formatDateTime(backupArchive.timestamp),
      [t('vm')]: 'Archived VM',
      [t('job')]: 'backup-job-456',
      [t('br')]: 'backup-repository-123',
      [t('type')]: t('incremental'),
      [t('tags')]: '',
    })
    expect(findLinks(mountCard(backupArchive))).toEqual([])
  })

  it('shows a full archive with its tags', () => {
    const wrapper = mountCard(createVmBackupArchive({ mode: 'full', tags: ['daily', 'prod'] }))

    expect(findLabelledValues(wrapper)[t('type')]).toBe(t('full'))
    expect(findTags(wrapper)).toEqual(['daily', 'prod'])
  })

  it('links the existing VM, job and BR', () => {
    vmCollectionMock.vms.value = [createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Current VM' })]
    job.value = { id: 'backup-job-456', name: 'Daily job' }
    br.value = {
      id: 'backup-repository-123',
      name: 'Local BR',
      url: 'file:///backups',
    } as FrontXoBackupRepository

    expect(findLinks(mountCard(createVmBackupArchive()))).toEqual([
      ['Current VM', '/vm/vm-1/dashboard'],
      ['Daily job', 'https://xo5.example.com/#/backup/backup-job-456/edit'],
      ['Local BR', '/admin/backup-repository/backup-repository-123/general'],
    ])
  })
})

it('copies the id of the archive', () => {
  expect(findCopiedValues(mountCard(createVmBackupArchive()))).toEqual({ [t('uuid')]: 'vm-backup-archive-123' })
})

it.each([
  ['XO config', createConfigBackupArchive(), 'config-backup-archive-123', t('backup:xo-config')],
  ['pool metadata', createPoolBackupArchive(), 'pool-backup-archive-123', t('backup:pool-metadata')],
])(
  'shows a %s archive without VM nor tags, with the job name kept in the archive',
  (_, backupArchive, id, type) => {
    expect(findLabelledValues(mountCard(backupArchive))).toEqual({
      [t('uuid')]: id,
      [t('date')]: formatDateTime(backupArchive.timestamp),
      [t('job')]: 'Archived job',
      [t('br')]: 'backup-repository-123',
      [t('type')]: type,
    })
  }
)

it('shows the job id of a metadata archive without job name', () => {
  expect(findLabelledValues(mountCard(createConfigBackupArchive({ jobName: undefined })))[t('job')]).toBe(
    'backup-job-456'
  )
})

it('puts the job and the BR of a XO config archive in a column on the right', () => {
  const columns = mountCard(createConfigBackupArchive()).findAllComponents(VtsColumn)

  expect(columns.map(column => findRowLabels(column))).toEqual([
    [t('uuid'), t('date'), t('type')],
    [t('job'), t('br')],
  ])
})

it.each([
  ['VM', createVmBackupArchive()],
  ['pool metadata', createPoolBackupArchive()],
])('keeps the job and the BR of a %s archive in a single column', (_, backupArchive) => {
  const columns = mountCard(backupArchive).findAllComponents(VtsColumn)

  expect(columns).toHaveLength(1)
  expect(findRowLabels(columns[0])).toContain(t('job'))
})
