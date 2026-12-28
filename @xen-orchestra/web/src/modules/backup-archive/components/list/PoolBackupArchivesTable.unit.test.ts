import PoolBackupArchivesTable from '@/modules/backup-archive/components/list/PoolBackupArchivesTable.vue'
import type { useXoConfigBackupArchiveCollection } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type {
  FrontXoPoolBackupArchive,
  useXoPoolBackupArchiveCollection,
} from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createBr } from '@/test/create-br.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createPool } from '@/test/create-pool.ts'
import { findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { mount } from '@vue/test-utils'
import { computed } from 'vue'
import type { Router } from 'vue-router'

const brsById = new Map<string, FrontXoBackupRepository>()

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

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  brsById.clear()
})

function mountTable(backupArchives: FrontXoPoolBackupArchive[], router?: Router) {
  return mount(PoolBackupArchivesTable, {
    props: { backupArchives, busy: false, error: false },
    global: createGlobalTestConfig({ router }),
  })
}

it('shows the date, pool and BR columns, without the job and tags', () => {
  const headers = mountTable([createPoolBackupArchive()])
    .findAll('thead th')
    .map(header => header.text())

  expect(headers).toEqual(expect.arrayContaining([t('date'), t('pool'), t('br')]))
  expect(headers).not.toContain(t('job'))
  expect(headers).not.toContain(t('tags'))
})

describe('pool', () => {
  it('links an existing pool to its dashboard, with its current name', () => {
    xoCollectionsMock.pools.value = [createPool({ id: 'pool-789' as FrontXoPool['id'], name_label: 'Current pool' })]

    const poolLink = findTableColumnCells(mountTable([createPoolBackupArchive()]), t('pool'))[0].getComponent(UiLink)

    expect(poolLink.text()).toBe('Current pool')
    expect(poolLink.attributes('href')).toBe('/pool/pool-789/dashboard')
  })

  it('shows the name kept in the archive, without link, for a pool no longer in XO', () => {
    const poolCell = findTableColumnCells(mountTable([createPoolBackupArchive()]), t('pool'))[0]

    expect(poolCell.text()).toBe('Archived pool')
    expect(poolCell.find('a').exists()).toBe(false)
  })
})

describe('BR', () => {
  it('links a known BR to its page', () => {
    const br = createBr({ name: 'NFS repository' })
    brsById.set(br.id, br)

    const brLink = findTableColumnCells(mountTable([createPoolBackupArchive()]), t('br'))[0].getComponent(UiLink)

    expect(brLink.text()).toBe('NFS repository')
    expect(brLink.attributes('href')).toBe(`/admin/backup-repository/${br.id}/general`)
  })

  it('shows the id, without link, for an unknown BR', () => {
    const brCell = findTableColumnCells(mountTable([createPoolBackupArchive()]), t('br'))[0]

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
        createPoolBackupArchive(
          {
            id: 'archive-1' as FrontXoPoolBackupArchive['id'],
            backupRepository: 'br-2' as FrontXoBackupRepository['id'],
            timestamp: 2,
          },
          { uuid: 'pool-1', name_label: 'Recent pool' }
        ),
        createPoolBackupArchive(
          {
            id: 'archive-2' as FrontXoPoolBackupArchive['id'],
            backupRepository: 'br-1' as FrontXoBackupRepository['id'],
            timestamp: 1,
          },
          { uuid: 'pool-2', name_label: 'Old pool' }
        ),
      ],
      router
    ),
  tableId: 'pool-backup-archives',
  column: { id: 'backupRepository', label: t('br') },
  sort: { rowLabel: t('pool'), whileShown: ['Old pool', 'Recent pool'], onceHidden: ['Recent pool', 'Old pool'] },
})
