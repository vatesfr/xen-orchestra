import PoolDashboardStoragesUsage from '@/modules/pool/components/dashboard/PoolDashboardStoragesUsage.vue'
import type { XoPoolDashboard } from '@/modules/pool/types/xo-pool-dashboard.type.ts'
import { createStorageTopFiveUsage, type StorageTopFiveUsage } from '@/test/create-pool-dashboard.ts'
import { itShowsDashboardCardStates } from '@/test/dashboard-card.ts'
import { findCardNumbers, findLegends } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import type { PoolDashboardCardProps } from '@/test/pool-dashboard-card.ts'
import { findProgressBarGroupStates } from '@core-test/find-progress-bar-group-states.ts'
import { mount } from '@vue/test-utils'

function mountStoragesUsage(props: PoolDashboardCardProps = {}) {
  return mount(PoolDashboardStoragesUsage, {
    props: { poolDashboard: withStorages([createStorageTopFiveUsage()]), ...props },
    global: createGlobalTestConfig(),
  })
}

function withStorages(topFiveUsage: StorageTopFiveUsage[]): XoPoolDashboard {
  return { srs: { topFiveUsage } }
}

itShowsDashboardCardStates(mountStoragesUsage, {
  dashboardProp: 'poolDashboard',
  title: [t('storage-usage'), t('top-#', 5)],
  missing: { 'the storage usage': { srs: {} } },
  findContent: findLegends,
  hasErrorState: true,
})

it('hands no item to its progress bars when the pool has no storage', () => {
  const wrapper = mountStoragesUsage({ poolDashboard: withStorages([]) })

  expect(findProgressBarGroupStates(wrapper)).toEqual([{ busy: false, hasError: false, itemCount: 0 }])
})

it('shows one progress bar per storage, the fullest first', () => {
  const wrapper = mountStoragesUsage({
    poolDashboard: withStorages([
      createStorageTopFiveUsage({ id: 'sr-1' as StorageTopFiveUsage['id'], name_label: 'Local storage', percent: 30 }),
      createStorageTopFiveUsage({ id: 'sr-2' as StorageTopFiveUsage['id'], name_label: 'Shared storage', percent: 70 }),
    ]),
  })

  expect(findLegends(wrapper)).toEqual([
    ['Shared storage', '70%'],
    ['Local storage', '30%'],
  ])
})

it('sums the usage and the free space across the storages', () => {
  const wrapper = mountStoragesUsage({
    poolDashboard: withStorages([
      createStorageTopFiveUsage({
        id: 'sr-1' as StorageTopFiveUsage['id'],
        physical_usage: 1073741824,
        size: 4294967296,
      }),
      createStorageTopFiveUsage({
        id: 'sr-2' as StorageTopFiveUsage['id'],
        physical_usage: 2147483648,
        size: 4294967296,
      }),
    ]),
  })

  expect(findCardNumbers(wrapper)).toEqual([
    [t('total-used'), '3 GiB'],
    [t('total-free'), '5 GiB'],
  ])
})
