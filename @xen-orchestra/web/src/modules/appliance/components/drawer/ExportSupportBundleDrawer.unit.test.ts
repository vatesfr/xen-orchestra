import ExportSupportBundleDrawer from '@/modules/appliance/components/drawer/ExportSupportBundleDrawer.vue'
import { SUPPORT_BUNDLE_GROUPS } from '@/modules/appliance/types/support-bundle.type.ts'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { cancelDrawer, submitDrawer } from '@/test/drawer.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { getInputWrapper } from '@core-test/find-input-labels.ts'
import { chooseSelectOption } from '@core-test/select.ts'
import { mount, type VueWrapper } from '@vue/test-utils'

mockXoCollections('pool')

const NOW = new Date('2026-12-30T12:00:00Z').getTime()

beforeEach(() => {
  xoCollectionsMock.reset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

function mountDrawer(props: { errorMessage?: string } = {}) {
  return mount(ExportSupportBundleDrawer, { props, global: createGlobalTestConfig(), attachTo: document.body })
}

async function fillPassphrases(wrapper: VueWrapper) {
  for (const input of wrapper.findAll('input[type="password"]')) {
    await input.setValue('secret')
  }
}

it('cancels from the cancel button', async () => {
  const wrapper = mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})

it('does not confirm without passphrase', async () => {
  const wrapper = mountDrawer()

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toBeUndefined()
})

it('confirms with the chosen pools and tasks period', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW)
  const pool = createPool({ name_label: 'Production' })
  xoCollectionsMock.pools.value = [pool, createPool({ id: OTHER_POOL_ID, name_label: 'Lab' })]
  const wrapper = mountDrawer()
  await fillPassphrases(wrapper)
  await chooseSelectOption(wrapper, 'Production', { container: getInputWrapper(wrapper, t('pools')) })
  await chooseSelectOption(wrapper, t('last-n-days', 7), {
    container: getInputWrapper(wrapper, t('appliance:support-bundle-tasks-period')),
  })

  await submitDrawer(wrapper)

  expect(wrapper.emitted('confirm')).toEqual([
    [
      {
        passphrase: 'secret',
        anonymize: false,
        groups: [...SUPPORT_BUNDLE_GROUPS],
        pools: [pool.id],
        tasksSince: NOW - 7 * 24 * 60 * 60 * 1000,
      },
    ],
  ])
})

it('shows why the export failed', () => {
  expect(mountDrawer({ errorMessage: 'interrupted' }).text()).toContain('interrupted')
})
