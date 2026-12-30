import { useXoPackageUpgradePlan } from '@/modules/xoa/composables/use-xo-package-upgrade-plan.composable.ts'
import { hasRequested } from '@/test/fetch-requests.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { stubFetchResponse, stubFetchServerError } from '@/test/stub-fetch-response.ts'
import type { PackageUpgradePlan } from '@vates/types'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

const PLAN_ENDPOINT = 'plugins/package-manager/updates/actions/plan'

const PLAN: PackageUpgradePlan = {
  upgraded: ['curl'],
  newlyInstalled: [],
  downloadSize: 1000,
  additionalDiskSpace: 0,
  checks: [{ id: 'package-lock', status: 'ok' }],
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

// the plan is debounced: let it run
async function settle() {
  await vi.runAllTimersAsync()
  await flushPromises()
}

function mountPlan(packageNames = ref<string[] | undefined>(undefined), enabled = ref(true)) {
  const { wrapper } = mountComposable(() => useXoPackageUpgradePlan(packageNames, enabled))

  return { vm: wrapper.vm, packageNames, enabled }
}

it('plans all packages, then plans again when the packages change', async () => {
  const fetchMock = stubFetchResponse(200, PLAN)
  const { vm, packageNames } = mountPlan()

  expect(vm.plan).toBeUndefined()

  await settle()

  expect(hasRequested('POST', PLAN_ENDPOINT, {})).toBe(true)
  expect(vm.plan).toEqual(PLAN)
  expect(vm.isPlanning).toBe(false)

  packageNames.value = ['curl']
  await settle()

  expect(hasRequested('POST', PLAN_ENDPOINT, { packages: ['curl'] })).toBe(true)
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('plans nothing while disabled, and forgets the previous plan', async () => {
  const fetchMock = stubFetchResponse(200, PLAN)
  const { vm, enabled } = mountPlan()

  await settle()
  expect(vm.plan).toEqual(PLAN)

  enabled.value = false
  await settle()

  expect(vm.plan).toBeUndefined()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('reports a failed plan', async () => {
  stubFetchServerError()
  const { vm } = mountPlan()

  await settle()

  expect(vm.plan).toBeUndefined()
  expect(vm.planError).toBeInstanceOf(Error)
  expect(vm.isPlanning).toBe(false)
})

it('plans again on demand', async () => {
  const fetchMock = stubFetchResponse(200, PLAN)
  const { vm } = mountPlan()

  await settle()
  await vm.refreshPlan()

  expect(fetchMock).toHaveBeenCalledTimes(2)
})
