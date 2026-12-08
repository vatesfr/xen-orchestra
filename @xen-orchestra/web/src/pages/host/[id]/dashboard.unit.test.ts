import DashboardAlarms from '@/modules/alarm/components/DashboardAlarms.vue'
import HostDashboardCpuProvisioning from '@/modules/host/components/dashboard/HostDashboardCpuProvisioning.vue'
import HostDashboardCpuUsageChart from '@/modules/host/components/dashboard/HostDashboardCpuUsageChart.vue'
import HostDashboardLoadAverageChart from '@/modules/host/components/dashboard/HostDashboardLoadAverageChart.vue'
import HostDashboardNetworkUsageChart from '@/modules/host/components/dashboard/HostDashboardNetworkUsageChart.vue'
import HostDashboardPatches from '@/modules/host/components/dashboard/HostDashboardPatches.vue'
import HostDashboardQuickInfo from '@/modules/host/components/dashboard/HostDashboardQuickInfo.vue'
import HostDashboardRamProvisioning from '@/modules/host/components/dashboard/HostDashboardRamProvisioning.vue'
import HostDashboardRamUsageChart from '@/modules/host/components/dashboard/HostDashboardRamUsageChart.vue'
import HostDashboardVmsStatus from '@/modules/host/components/dashboard/HostDashboardVmsStatus.vue'
import { useXoHostAlarmsCollection } from '@/modules/host/remote-resources/use-xo-host-alarms-collection.ts'
import HostDashboardPage from '@/pages/host/[id]/dashboard.vue'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { createHost } from '@/test/create-host.ts'
import { findShownComponents } from '@/test/find-shown-components.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

mockXoCurrentUser()

const useFetchStatsMock = mockedExport(useFetchStats)
const useXoHostAlarmsCollectionMock = mockedExport(useXoHostAlarmsCollection)

const ADMIN_SECTIONS = [
  DashboardAlarms,
  HostDashboardPatches,
  HostDashboardVmsStatus,
  HostDashboardRamProvisioning,
  HostDashboardCpuProvisioning,
]

const STATS_CHARTS = [
  HostDashboardCpuUsageChart,
  HostDashboardRamUsageChart,
  HostDashboardNetworkUsageChart,
  HostDashboardLoadAverageChart,
]

const SECTIONS = [HostDashboardQuickInfo, ...ADMIN_SECTIONS, ...STATS_CHARTS]

beforeEach(() => {
  currentUserMock.reset()
})

function mountPage({ isAdmin }: { isAdmin: boolean }) {
  currentUserMock.setAdmin(isAdmin)
  useFetchStatsMock.mockReturnValue({ data: ref({}), isFetching: ref(false), error: ref(null) })

  useXoHostAlarmsCollectionMock.mockReturnValue({
    hostAlarms: ref([]),
    areHostAlarmsReady: ref(true),
    hasHostAlarmFetchError: ref(false),
  })

  return mount(HostDashboardPage, { props: { host: createHost() }, shallow: true, global: createGlobalTestConfig() })
}

it('shows every section to an admin', () => {
  const wrapper = mountPage({ isAdmin: true })

  expect(findShownComponents(wrapper, SECTIONS)).toEqual(SECTIONS)
})

it('only shows the quick info and the stats charts to a non-admin user', () => {
  const wrapper = mountPage({ isAdmin: false })

  expect(findShownComponents(wrapper, SECTIONS)).toEqual([HostDashboardQuickInfo, ...STATS_CHARTS])
})

it.each([true, false])('fetches the alarms for an admin only (admin: %s)', isAdmin => {
  mountPage({ isAdmin })

  expect(isRemoteResourceEnabled(useXoHostAlarmsCollectionMock)).toBe(isAdmin)
})
