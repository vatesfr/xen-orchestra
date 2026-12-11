import DashboardAlarms from '@/modules/alarm/components/DashboardAlarms.vue'
import { useXoAlarmCollection } from '@/modules/alarm/remote-resources/use-xo-alarm-collection.ts'
import SiteDashboardPoolsStatus from '@/modules/site/components/dashboard/SiteDashboardPoolsStatus.vue'
import { useXoVmControllerCollection } from '@/modules/vm/remote-resources/use-xo-vm-controller-collection.ts'
import SiteDashboardPage from '@/pages/(site)/dashboard.vue'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findShownComponents } from '@/test/find-shown-components.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { isRemoteResourceEnabled } from '@/test/is-remote-resource-enabled.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { flushPromises, mount } from '@vue/test-utils'
import { ref, toValue } from 'vue'

mockXoCollections('host', 'sr')
mockXoCurrentUser()
mockXoVmCollection()

const useXoAlarmCollectionMock = mockedExport(useXoAlarmCollection)
const useXoVmControllerCollectionMock = mockedExport(useXoVmControllerCollection)

const SECTIONS = [SiteDashboardPoolsStatus, DashboardAlarms]

beforeEach(() => {
  currentUserMock.reset()
  xoCollectionsMock.reset()
  vmCollectionMock.reset()
})

async function mountPage({ isAdmin }: { isAdmin: boolean }) {
  currentUserMock.setAdmin(isAdmin)
  useXoVmControllerCollectionMock.mockReturnValue({ areVmControllersReady: ref(true) })

  useXoAlarmCollectionMock.mockReturnValue({
    alarms: ref([]),
    areAlarmsReady: ref(true),
    hasAlarmFetchError: ref(false),
  })

  const router = createTestRouter()

  await router.push({ name: '/(site)/dashboard' })

  const wrapper = mount(SiteDashboardPage, { shallow: true, global: createGlobalTestConfig({ router }) })

  await flushPromises()

  return { wrapper, router }
}

it('shows the dashboard to an admin', async () => {
  const { wrapper, router } = await mountPage({ isAdmin: true })

  expect(findShownComponents(wrapper, SECTIONS)).toEqual(SECTIONS)
  expect(router.currentRoute.value.name).toBe('/(site)/dashboard')
})

it('sends a non-admin user to the VMs tab without showing the dashboard', async () => {
  const { wrapper, router } = await mountPage({ isAdmin: false })

  expect(findShownComponents(wrapper, SECTIONS)).toEqual([])
  expect(router.currentRoute.value.name).toBe('/(site)/vms')
})

it.each([true, false])(
  'fetches the alarms and the objects they link to for an admin only (admin: %s)',
  async isAdmin => {
    await mountPage({ isAdmin })

    expect(isRemoteResourceEnabled(useXoAlarmCollectionMock)).toBe(isAdmin)
    expect(toValue(xoCollectionsMock.isEnabled.host)).toBe(isAdmin)
    expect(toValue(xoCollectionsMock.isEnabled.sr)).toBe(isAdmin)
    expect(toValue(vmCollectionMock.isEnabled)).toBe(isAdmin)
    expect(isRemoteResourceEnabled(useXoVmControllerCollectionMock)).toBe(isAdmin)
  }
)
