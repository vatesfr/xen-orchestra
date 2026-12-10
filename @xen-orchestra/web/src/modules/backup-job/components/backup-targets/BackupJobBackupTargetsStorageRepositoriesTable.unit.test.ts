import BackupJobBackupTargetsStorageRepositoriesTable from '@/modules/backup-job/components/backup-targets/BackupJobBackupTargetsStorageRepositoriesTable.vue'
import type { FrontXoPbd } from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createPbd } from '@/test/create-pbd.ts'
import { createSr } from '@/test/create-sr.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { findTableColumn, findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('host', 'pbd', 'pool', 'sr')

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pbds.value = [createPbd({ id: 'pbd-1' as FrontXoPbd['id'], attached: true })]
})

const localSr = createSr({
  id: 'sr-local' as FrontXoSr['id'],
  name_label: 'Local SR',
  $PBDs: ['pbd-1' as FrontXoPbd['id']],
  size: 10_737_418_240,
  physical_usage: 2_147_483_648,
})
const nfsSr = createSr({ id: 'sr-nfs' as FrontXoSr['id'], name_label: 'NFS SR' })

function mountTable(srs: FrontXoSr[] = [localSr, nfsSr], { busy = false, error = false } = {}) {
  return mount(BackupJobBackupTargetsStorageRepositoriesTable, {
    props: { srs, busy, error },
    global: createGlobalTestConfig(),
  })
}

function formatSize(size: number) {
  const { value, prefix } = formatSizeRaw(size, 2)

  return { value: String(value), prefix }
}

it('tells when the backup job has no storage repository', () => {
  expect(mountTable([]).text()).toContain(t('no-storage-repository-detected'))
})

it('lists the storage repositories, linked to their page with the icon of their connection status', () => {
  const links = findTableColumnCells(mountTable(), t('storage-repository')).map(cell => cell.getComponent(UiLink))

  expect(links.map(link => [link.text(), link.attributes('href'), link.props('icon')])).toEqual([
    ['Local SR', '/sr/sr-local?from=pool', 'object:sr:connected'],
    ['NFS SR', '/sr/sr-nfs?from=pool', 'object:sr:disconnected'],
  ])
})

it('shows the used space, the remaining space and the total capacity', () => {
  const wrapper = mountTable([localSr])

  const used = formatSize(2_147_483_648)
  const remaining = formatSize(10_737_418_240 - 2_147_483_648)
  const total = formatSize(10_737_418_240)

  expect(findTableColumn(wrapper, t('used-space'))[0]).toContain(used.value)
  expect(findTableColumn(wrapper, t('used-space'))[0]).toContain(used.prefix)
  expect(findTableColumn(wrapper, t('remaining-space'))[0]).toContain(remaining.value)
  expect(findTableColumn(wrapper, t('total-capacity'))[0]).toContain(total.value)
})

it('shows only the busy state while loading', () => {
  expect(findStateHeroTypes(mountTable([], { busy: true }))).toEqual(['busy'])
})

it('shows only the error state when the storage repositories could not be loaded', () => {
  expect(findStateHeroTypes(mountTable([], { error: true }))).toEqual(['error'])
})

describe('sort', () => {
  it('sorts the storage repositories by their remaining space', async () => {
    const router = createTestRouter()

    await router.push({ path: '/', query: { 'backup-job-backup-target-srs.sort': 'remainingSpace,desc' } })

    const wrapper = mount(BackupJobBackupTargetsStorageRepositoriesTable, {
      props: {
        srs: [
          createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'Alpha SR', size: 10_000, physical_usage: 9_000 }),
          createSr({ id: 'sr-2' as FrontXoSr['id'], name_label: 'Beta SR', size: 5_000, physical_usage: 1_000 }),
        ],
        busy: false,
        error: false,
      },
      global: createGlobalTestConfig({ router }),
    })

    expect(findTableColumn(wrapper, t('storage-repository'))).toEqual(['Beta SR', 'Alpha SR'])
  })
})
