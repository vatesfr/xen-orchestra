import BackupJobBackupTargetsBackupRepositoriesTable from '@/modules/backup-job/components/backup-targets/BackupJobBackupTargetsBackupRepositoriesTable.vue'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createBr } from '@/test/create-br.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { findTableColumn, findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { mount } from '@vue/test-utils'

const sizedBr = createBr({
  id: 'br-1' as FrontXoBackupRepository['id'],
  name: 'Main BR',
  size: 10_737_418_240,
  used: 2_147_483_648,
  available: 8_589_934_592,
})
const unsizedBr = createBr({
  id: 'br-2' as FrontXoBackupRepository['id'],
  name: 'Other BR',
  size: undefined,
  used: undefined,
  available: undefined,
})

function mountTable(brs: FrontXoBackupRepository[] = [sizedBr, unsizedBr], { busy = false, error = false } = {}) {
  return mount(BackupJobBackupTargetsBackupRepositoriesTable, {
    props: { brs, busy, error },
    global: createGlobalTestConfig(),
  })
}

it('tells when the backup job has no backup repository', () => {
  expect(mountTable([]).text()).toContain(t('no-backup-repository-detected'))
})

it('lists the backup repositories, linked to their page', () => {
  const links = findTableColumnCells(mountTable(), t('backup-repository')).map(cell => cell.getComponent(UiLink))

  expect(links.map(link => [link.text(), link.attributes('href')])).toEqual([
    ['Main BR', '/admin/backup-repository/br-1/general'],
    ['Other BR', '/admin/backup-repository/br-2/general'],
  ])
})

it('shows the icon of the connection status of the backup repository', () => {
  const links = findTableColumnCells(
    mountTable([sizedBr, createBr({ id: 'br-3' as FrontXoBackupRepository['id'], enabled: false })]),
    t('backup-repository')
  ).map(cell => cell.getComponent(UiLink).props('icon'))

  expect(links).toEqual(['object:br:connected', 'object:br:disabled'])
})

it('shows the used space, the remaining space and the total capacity', () => {
  const wrapper = mountTable([sizedBr])

  const used = formatSizeRaw(2_147_483_648, 2)
  const remaining = formatSizeRaw(8_589_934_592, 2)
  const total = formatSizeRaw(10_737_418_240, 2)

  expect(findTableColumn(wrapper, t('used-space'))[0]).toContain(`${used.value}`)
  expect(findTableColumn(wrapper, t('used-space'))[0]).toContain(used.prefix)
  expect(findTableColumn(wrapper, t('remaining-space'))[0]).toContain(`${remaining.value}`)
  expect(findTableColumn(wrapper, t('total-capacity'))[0]).toContain(`${total.value}`)
})

it('leaves the spaces empty for a backup repository without size information', () => {
  const wrapper = mountTable([unsizedBr])

  expect(findTableColumn(wrapper, t('used-space'))).toEqual([''])
  expect(findTableColumn(wrapper, t('remaining-space'))).toEqual([''])
  expect(findTableColumn(wrapper, t('total-capacity'))).toEqual([''])
})

it('shows only the busy state while loading', () => {
  expect(findStateHeroTypes(mountTable([], { busy: true }))).toEqual(['busy'])
})

it('shows only the error state when the backup repositories could not be loaded', () => {
  expect(findStateHeroTypes(mountTable([], { error: true }))).toEqual(['error'])
})

describe('sort', () => {
  it('sorts the backup repositories by their total capacity in bytes, not by the displayed value', async () => {
    const router = createTestRouter()

    await router.push({ path: '/', query: { 'backup-job-backup-target-brs.sort': 'totalCapacity,desc' } })

    const wrapper = mount(BackupJobBackupTargetsBackupRepositoriesTable, {
      props: {
        brs: [
          createBr({ id: 'br-1' as FrontXoBackupRepository['id'], name: 'Alpha BR', size: 524_288_000 }),
          createBr({ id: 'br-2' as FrontXoBackupRepository['id'], name: 'Beta BR', size: 1_073_741_824 }),
        ],
        busy: false,
        error: false,
      },
      global: createGlobalTestConfig({ router }),
    })

    expect(findTableColumn(wrapper, t('backup-repository'))).toEqual(['Beta BR', 'Alpha BR'])
  })
})
