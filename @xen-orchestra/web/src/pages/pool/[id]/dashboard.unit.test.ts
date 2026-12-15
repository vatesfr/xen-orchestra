import DashboardAlarms from '@/modules/alarm/components/DashboardAlarms.vue'
import { useXoAlarmCollection } from '@/modules/alarm/remote-resources/use-xo-alarm-collection.ts'
import PoolDashboardCpuChart from '@/modules/pool/components/dashboard/chart-usage/PoolDashboardCpuChart.vue'
import PoolDashboardNetworkChart from '@/modules/pool/components/dashboard/chart-usage/PoolDashboardNetworkChart.vue'
import PoolDashboardRamChart from '@/modules/pool/components/dashboard/chart-usage/PoolDashboardRamChart.vue'
import PoolDashboardCpuProvisioning from '@/modules/pool/components/dashboard/PoolDashboardCpuProvisioning.vue'
import PoolDashboardCpuUsage from '@/modules/pool/components/dashboard/PoolDashboardCpuUsage.vue'
import PoolDashboardHostsPatches from '@/modules/pool/components/dashboard/PoolDashboardHostsPatches.vue'
import PoolDashboardRamUsage from '@/modules/pool/components/dashboard/PoolDashboardRamUsage.vue'
import PoolDashboardStatus from '@/modules/pool/components/dashboard/PoolDashboardStatus.vue'
import PoolDashboardStoragesUsage from '@/modules/pool/components/dashboard/PoolDashboardStoragesUsage.vue'
import { useXoPoolDashboard } from '@/modules/pool/remote-resources/use-xo-pool-dashboard.ts'
import { useXoVmControllerCollection } from '@/modules/vm/remote-resources/use-xo-vm-controller-collection.ts'
import PoolDashboardPage from '@/pages/pool/[id]/dashboard.vue'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { createPool } from '@/test/create-pool.ts'
import { findShownComponents } from '@/test/find-shown-components.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { mount } from '@vue/test-utils'
import { ref, toValue } from 'vue'

mockXoCollections('host', 'sr')
mockXoCurrentUser()
mockXoVmCollection()

const useFetchStatsMock = mockedExport(useFetchStats)
const useXoPoolDashboardMock = mockedExport(useXoPoolDashboard)
const useXoAlarmCollectionMock = mockedExport(useXoAlarmCollection)
const useXoVmControllerCollectionMock = mockedExport(useXoVmControllerCollection)

const STATS_CHARTS = [PoolDashboardNetworkChart, PoolDashboardRamChart, PoolDashboardCpuChart]

const SECTIONS = [
  PoolDashboardStatus,
  DashboardAlarms,
  PoolDashboardHostsPatches,
  PoolDashboardStoragesUsage,
  PoolDashboardRamUsage,
  PoolDashboardCpuProvisioning,
  PoolDashboardCpuUsage,
  ...STATS_CHARTS,
]

beforeEach(() => {
  currentUserMock.reset()
  xoCollectionsMock.reset()
  vmCollectionMock.reset()
})

function mountPage({ isAdmin }: { isAdmin: boolean }) {
  currentUserMock.setAdmin(isAdmin)
  useFetchStatsMock.mockReturnValue({ data: ref({}), isFetching: ref(false), error: ref(null) })
  useXoPoolDashboardMock.mockReturnValue({ poolDashboard: ref(), hasError: ref(false) })
  useXoVmControllerCollectionMock.mockReturnValue({ areVmControllersReady: ref(true) })

  useXoAlarmCollectionMock.mockReturnValue({
    useGetAlarmsByIds: () => ref([]),
    areAlarmsReady: ref(true),
    hasAlarmFetchError: ref(false),
  })

  return mount(PoolDashboardPage, { props: { pool: createPool() }, shallow: true, global: createGlobalTestConfig() })
}

it('shows every section to an admin', () => {
  const wrapper = mountPage({ isAdmin: true })

  expect(findShownComponents(wrapper, SECTIONS)).toEqual(SECTIONS)
})

it('only shows the stats charts to a non-admin user', () => {
  const wrapper = mountPage({ isAdmin: false })

  expect(findShownComponents(wrapper, SECTIONS)).toEqual(STATS_CHARTS)
})

it.each([true, false])('fetches the dashboard and the alarms for an admin only (admin: %s)', isAdmin => {
  mountPage({ isAdmin })

  expect(isRemoteResourceEnabled(useXoPoolDashboardMock)).toBe(isAdmin)
  expect(isRemoteResourceEnabled(useXoAlarmCollectionMock)).toBe(isAdmin)
})

it.each([true, false])('fetches the objects the alarms link to for an admin only (admin: %s)', isAdmin => {
  mountPage({ isAdmin })

  expect(toValue(xoCollectionsMock.isEnabled.host)).toBe(isAdmin)
  expect(toValue(xoCollectionsMock.isEnabled.sr)).toBe(isAdmin)
  expect(toValue(vmCollectionMock.isEnabled)).toBe(isAdmin)
  expect(isRemoteResourceEnabled(useXoVmControllerCollectionMock)).toBe(isAdmin)
})
