import PackageUpgradePlanCard from '@/modules/xoa/components/plan/PackageUpgradePlanCard.vue'
import { useXoPackageUpgradePlan } from '@/modules/xoa/composables/use-xo-package-upgrade-plan.composable.ts'
import { useXoPackageUpgradeJob } from '@/modules/xoa/jobs/xo-package-upgrade.job.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import type { PackageUpgradeCheck, PackageUpgradePlan, UpgradablePackage } from '@vates/types'
import { flushPromises, mount } from '@vue/test-utils'
import { type MaybeRefOrGetter, ref, toValue } from 'vue'

mockOverlay()

const useXoPackageUpgradePlanMock = mockedExport(useXoPackageUpgradePlan)
const useXoPackageUpgradeJobMock = mockedExport(useXoPackageUpgradeJob)

const runMock = vi.fn()
const refreshPlanMock = vi.fn()

function createPackage(name: string, isSecurityUpdate = false): UpgradablePackage {
  return { name, version: '2', installedVersion: '1', release: 'stable', description: '', isSecurityUpdate }
}

const CURL = createPackage('curl', true)
const PATCH = createPackage('patch')

function createPlan(checks: PackageUpgradeCheck[]): PackageUpgradePlan {
  return {
    upgraded: ['curl', 'patch'],
    newlyInstalled: ['libcurl4'],
    downloadSize: 1000,
    additionalDiskSpace: 0,
    checks,
  }
}

const OK_CHECKS: PackageUpgradeCheck[] = [{ id: 'package-lock', status: 'ok' }]

beforeEach(() => {
  runMock.mockReset()
  refreshPlanMock.mockReset()
  overlayMock.reset()

  useXoPackageUpgradeJobMock.mockReturnValue({ run: runMock, canRun: ref(true), isRunning: ref(false) })
})

function mockPlan(
  plan: PackageUpgradePlan | undefined,
  { isPlanning = false, planError = undefined as Error | undefined } = {}
) {
  useXoPackageUpgradePlanMock.mockReturnValue({
    plan: ref(plan),
    isPlanning: ref(isPlanning),
    planError: ref(planError),
    refreshPlan: refreshPlanMock,
  })
}

async function mountCard(selectedPackageNames: string[] = []) {
  const wrapper = mount(PackageUpgradePlanCard, {
    props: { upgradablePackages: [CURL, PATCH], securityUpdatePackages: [CURL], selectedPackageNames },
    global: createGlobalTestConfig(),
  })

  await flushPromises()

  return wrapper
}

function getStartButton(wrapper: Awaited<ReturnType<typeof mountCard>>) {
  const button = wrapper.findAllComponents(UiButton).find(button => button.text() === t('action:start-upgrade'))

  if (button === undefined) {
    throw new Error('no start button')
  }

  return button
}

// the reactive arguments the card gave the plan composable
function getPlanArgs() {
  return useXoPackageUpgradePlanMock.mock.lastCall as [MaybeRefOrGetter<unknown>, MaybeRefOrGetter<unknown>]
}

// picks a radio of the card: a scope (`all`…) or a way to upgrade (`reboot-if-needed`, `no-reboot`)
async function chooseScope(wrapper: Awaited<ReturnType<typeof mountCard>>, scope: string) {
  await wrapper.get(`input[type="radio"][value="${scope}"]`).setValue()
  await flushPromises()
}

it('plans all the upgradable packages by default', async () => {
  mockPlan(createPlan(OK_CHECKS))

  await mountCard()

  const [packageNames, enabled] = getPlanArgs()
  expect(toValue(packageNames)).toBeUndefined()
  expect(toValue(enabled)).toBe(true)
})

it('asks how to upgrade before the upgrade can start', async () => {
  mockPlan(createPlan(OK_CHECKS))

  const wrapper = await mountCard()

  expect(wrapper.text()).toContain(t('os-updates:choose-how'))
  expect(getStartButton(wrapper).props('disabled')).toBe(true)

  await chooseScope(wrapper, 'no-reboot')

  expect(wrapper.text()).not.toContain(t('os-updates:choose-how'))
  expect(getStartButton(wrapper).props('disabled')).toBe(false)

  const [request] = useXoPackageUpgradeJobMock.mock.lastCall as [MaybeRefOrGetter<unknown>]
  expect(toValue(request)).toEqual({ packages: undefined, reboot: false })
})

it('plans the security updates, then the selection', async () => {
  mockPlan(createPlan(OK_CHECKS))

  const wrapper = await mountCard(['patch'])
  const [packageNames] = getPlanArgs()

  await chooseScope(wrapper, 'security')
  expect(toValue(packageNames)).toEqual(['curl'])

  await chooseScope(wrapper, 'selection')
  expect(toValue(packageNames)).toEqual(['patch'])
})

it('asks for a selection instead of planning an empty one', async () => {
  mockPlan(createPlan(OK_CHECKS))

  const wrapper = await mountCard([])
  const [, enabled] = getPlanArgs()

  await chooseScope(wrapper, 'selection')

  expect(toValue(enabled)).toBe(false)
  expect(wrapper.text()).toContain(t('os-updates:plan-nothing-selected'))
})

it('starts the upgrade after confirmation when the checks pass, warnings included', async () => {
  mockPlan(createPlan([...OK_CHECKS, { id: 'running-tasks', status: 'warning', count: 1 }]))

  const wrapper = await mountCard()
  await chooseScope(wrapper, 'reboot-if-needed')
  const startButton = getStartButton(wrapper)

  expect(startButton.props('disabled')).toBe(false)
  expect(wrapper.text()).toContain(t('os-updates:plan-newly-installed', { packages: 'libcurl4' }))

  await startButton.trigger('click')
  await flushPromises()

  expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({
    props: { chosenPackages: ['curl', 'patch'], dependencyPackages: ['libcurl4'], reboot: true },
  })

  overlayMock.confirmOpened()

  expect(runMock).toHaveBeenCalledWith({ detached: true })
})

it('tells apart the chosen packages from the ones pulled in by the selection', async () => {
  mockPlan(createPlan(OK_CHECKS))

  const wrapper = await mountCard(['curl'])
  await chooseScope(wrapper, 'selection')
  await chooseScope(wrapper, 'no-reboot')

  await getStartButton(wrapper).trigger('click')
  await flushPromises()

  expect(overlayMock.getOverlay().open).toHaveBeenCalledWith({
    props: { chosenPackages: ['curl'], dependencyPackages: ['patch', 'libcurl4'], reboot: false },
  })
})

it('blocks the upgrade on a failed check', async () => {
  mockPlan(createPlan([{ id: 'disk-space', status: 'error', free: 1, required: 1000 }]))

  const wrapper = await mountCard()

  expect(getStartButton(wrapper).props('disabled')).toBe(true)
})

it('blocks the upgrade while planning or when the plan failed', async () => {
  mockPlan(undefined, { isPlanning: true })
  expect(getStartButton(await mountCard()).props('disabled')).toBe(true)

  mockPlan(undefined, { planError: new Error('unmet dependencies') })
  const wrapper = await mountCard()
  expect(getStartButton(wrapper).props('disabled')).toBe(true)
  expect(wrapper.text()).toContain('unmet dependencies')
})

it('plans again on demand', async () => {
  mockPlan(createPlan(OK_CHECKS))

  const wrapper = await mountCard()
  const runAgain = wrapper.findAllComponents(UiButton).find(button => button.text() === t('action:run-again'))

  await runAgain?.trigger('click')

  expect(refreshPlanMock).toHaveBeenCalledOnce()
})
