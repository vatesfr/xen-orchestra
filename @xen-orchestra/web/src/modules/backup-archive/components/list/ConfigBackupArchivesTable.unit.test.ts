import ConfigBackupArchivesTable from '@/modules/backup-archive/components/list/ConfigBackupArchivesTable.vue'
import type {
  FrontXoConfigBackupArchive,
  useXoConfigBackupArchiveCollection,
} from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type { useXoPoolBackupArchiveCollection } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createBr } from '@/test/create-br.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { mount } from '@vue/test-utils'
import { computed } from 'vue'
import type { Router } from 'vue-router'

const brsById = new Map<string, FrontXoBackupRepository>()

const jobsById = new Map<string, { id: string; name?: string }>()

mockXoRoutes()

mockXoVmCollection()

mockXoCollections('pool')

mockXoTaskUtils()

mockModule(import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'), () => ({
  useXoBackupRepositoryCollection: (() => ({
    backupRepositories: computed(() => [...brsById.values()]),
    getBackupRepositoryById: (id: string) => brsById.get(id),
  })) as unknown as typeof useXoBackupRepositoryCollection,
}))

mockModule(import('@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'), () => ({
  useXoPoolBackupArchiveCollection: (() => ({
    reloadPoolBackupArchives: vi.fn(),
  })) as unknown as typeof useXoPoolBackupArchiveCollection,
}))

mockModule(import('@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'), () => ({
  useXoConfigBackupArchiveCollection: (() => ({
    reloadConfigBackupArchives: vi.fn(),
  })) as unknown as typeof useXoConfigBackupArchiveCollection,
}))

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({
    getBackupJobById: (id: string) => jobsById.get(id),
  })) as unknown as typeof useXoBackupJobCollection,
}))

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  brsById.clear()
  jobsById.clear()
})

function mountTable(backupArchives: FrontXoConfigBackupArchive[], router?: Router) {
  return mount(ConfigBackupArchivesTable, {
    props: { backupArchives, busy: false, error: false },
    global: createGlobalTestConfig({ router }),
  })
}

describe('job', () => {
  it('links an existing job to its detail page', () => {
    jobsById.set('backup-job-456', { id: 'backup-job-456', name: 'Daily XO config' })

    const jobLink = findTableColumnCells(mountTable([createConfigBackupArchive()]), t('job'))[0].getComponent(UiLink)

    expect(jobLink.text()).toBe('Daily XO config')
    expect(jobLink.attributes('href')).toBe('/admin/backup-job/backup-job-456/logs')
  })

  it('shows the name kept in the archive, without link, for a deleted job', () => {
    const jobCell = findTableColumnCells(mountTable([createConfigBackupArchive()]), t('job'))[0]

    expect(jobCell.text()).toBe('Archived job')
    expect(jobCell.find('a').exists()).toBe(false)
  })
})

describe('BR', () => {
  it('links a known BR to its page', () => {
    const br = createBr({ name: 'NFS repository' })
    brsById.set(br.id, br)

    const brLink = findTableColumnCells(mountTable([createConfigBackupArchive()]), t('br'))[0].getComponent(UiLink)

    expect(brLink.text()).toBe('NFS repository')
    expect(brLink.attributes('href')).toBe(`/admin/backup-repository/${br.id}/general`)
  })

  it('shows the id, without link, for an unknown BR', () => {
    const brCell = findTableColumnCells(mountTable([createConfigBackupArchive()]), t('br'))[0]

    expect(brCell.text()).toBe('backup-repository-123')
    expect(brCell.find('a').exists()).toBe(false)
  })
})

it('shows that no archive is available when there is none', () => {
  expect(mountTable([]).text()).toContain(t('no-backup-archive-available'))
})

describeColumnVisibility({
  mountTable: router =>
    mountTable(
      [
        createConfigBackupArchive({
          id: 'archive-1' as FrontXoConfigBackupArchive['id'],
          backupRepository: 'br-2' as FrontXoBackupRepository['id'],
          jobName: 'Recent job',
          timestamp: 2,
        }),
        createConfigBackupArchive({
          id: 'archive-2' as FrontXoConfigBackupArchive['id'],
          backupRepository: 'br-1' as FrontXoBackupRepository['id'],
          jobName: 'Old job',
          timestamp: 1,
        }),
      ],
      router
    ),
  tableId: 'config-backup-archives',
  column: { id: 'backupRepository', label: t('br') },
  sort: { rowLabel: t('job'), whileShown: ['Old job', 'Recent job'], onceHidden: ['Recent job', 'Old job'] },
})
