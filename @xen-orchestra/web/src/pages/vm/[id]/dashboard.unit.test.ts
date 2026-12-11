import DashboardAlarms from '@/modules/alarm/components/DashboardAlarms.vue'
import VmDashboardBackupArchives from '@/modules/vm/components/dashboard/VmDashboardBackupArchives.vue'
import VmDashboardBackupReplication from '@/modules/vm/components/dashboard/VmDashboardBackupReplication.vue'
import VmDashboardBackupRuns from '@/modules/vm/components/dashboard/VmDashboardBackupRuns.vue'
import VmDashboardCpuUsageChart from '@/modules/vm/components/dashboard/VmDashboardCpuUsageChart.vue'
import VmDashboardNetworkUsageChart from '@/modules/vm/components/dashboard/VmDashboardNetworkUsageChart.vue'
import VmDashboardQuickInfo from '@/modules/vm/components/dashboard/VmDashboardQuickInfo.vue'
import VmDashboardRamUsageChart from '@/modules/vm/components/dashboard/VmDashboardRamUsageChart.vue'
import VmDashboardVdiUsageChart from '@/modules/vm/components/dashboard/VmDashboardVdiUsageChart.vue'
import { useXoVmAlarmsCollection } from '@/modules/vm/remote-resources/use-xo-vm-alarms-collection.ts'
import { useXoVmDashboard } from '@/modules/vm/remote-resources/use-xo-vm-dashboard.ts'
import VmDashboardPage from '@/pages/vm/[id]/dashboard.vue'
import { useFetchStats } from '@/shared/composables/fetch-stats.composable.ts'
import { createVm } from '@/test/create-vm.ts'
import { findShownComponents } from '@/test/find-shown-components.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

mockXoCurrentUser()

const useFetchStatsMock = mockedExport(useFetchStats)
const useXoVmDashboardMock = mockedExport(useXoVmDashboard)
const useXoVmAlarmsCollectionMock = mockedExport(useXoVmAlarmsCollection)

const ADMIN_SECTIONS = [VmDashboardBackupRuns, VmDashboardBackupArchives, VmDashboardBackupReplication, DashboardAlarms]

const STATS_CHARTS = [
  VmDashboardCpuUsageChart,
  VmDashboardRamUsageChart,
  VmDashboardNetworkUsageChart,
  VmDashboardVdiUsageChart,
]

const SECTIONS = [VmDashboardQuickInfo, ...ADMIN_SECTIONS, ...STATS_CHARTS]

beforeEach(() => {
  currentUserMock.reset()
})

function mountPage({ isAdmin }: { isAdmin: boolean }) {
  currentUserMock.setAdmin(isAdmin)
  useFetchStatsMock.mockReturnValue({ data: ref({}), isFetching: ref(false), error: ref(null) })
  useXoVmDashboardMock.mockReturnValue({ vmDashboard: ref(), hasError: ref(false) })

  useXoVmAlarmsCollectionMock.mockReturnValue({
    vmAlarms: ref([]),
    areVmAlarmsReady: ref(true),
    hasVmAlarmFetchError: ref(false),
  })

  return mount(VmDashboardPage, { props: { vm: createVm() }, shallow: true, global: createGlobalTestConfig() })
}

it('shows every section to an admin', () => {
  const wrapper = mountPage({ isAdmin: true })

  expect(findShownComponents(wrapper, SECTIONS)).toEqual(SECTIONS)
})

it('only shows the quick info and the stats charts to a non-admin user', () => {
  const wrapper = mountPage({ isAdmin: false })

  expect(findShownComponents(wrapper, SECTIONS)).toEqual([VmDashboardQuickInfo, ...STATS_CHARTS])
})

it.each([true, false])('fetches the dashboard and the alarms for an admin only (admin: %s)', isAdmin => {
  mountPage({ isAdmin })

  expect(isRemoteResourceEnabled(useXoVmDashboardMock)).toBe(isAdmin)
  expect(isRemoteResourceEnabled(useXoVmAlarmsCollectionMock)).toBe(isAdmin)
})
