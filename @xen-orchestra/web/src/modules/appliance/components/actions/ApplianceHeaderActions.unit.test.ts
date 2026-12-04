import ApplianceHeaderActions from '@/modules/appliance/components/actions/ApplianceHeaderActions.vue'
import { useXoaUpgrade } from '@/modules/appliance/composables/use-xoa-upgrade.composable.ts'
import { useXoaRestartXoServerJob } from '@/modules/appliance/jobs/xoa-restart-xo-server.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import type { ApplianceUpgrade } from '@/modules/appliance/types/appliance-upgrade.type.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { findHeadBarActionLabels, findMenuEntries, openMoreActions } from '@/test/head-bar-actions.ts'
import { t } from '@/test/i18n.ts'
import { collapseOnOverflowMock, mockCollapseOnOverflow } from '@/test/mock-collapse-on-overflow.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const { collapsedCount } = collapseOnOverflowMock

const restartJob = createJobStub(useXoaRestartXoServerJob)

const packagesResource = mockedExport(useXoaPackages)

const xoaUpgrade = mockedExport(useXoaUpgrade)

const upgrade = ref<ApplianceUpgrade>()

mockCollapseOnOverflow()

mockOverlay()

beforeEach(() => {
  collapseOnOverflowMock.reset()
  restartJob.reset()
  overlayMock.reset()

  upgrade.value = undefined
  packagesResource.mockReturnValue({ checkUpdates: vi.fn(), isCheckingUpdates: ref(false) })
  xoaUpgrade.mockReturnValue({ upgrade })
})

function mountActions() {
  return mount(ApplianceHeaderActions, { global: createGlobalTestConfig() })
}

describe('when every action fits', () => {
  it('shows the check for updates and restart xo-server actions in the header', () => {
    const wrapper = mountActions()

    expect(findHeadBarActionLabels(wrapper)).toEqual([t('action:check-for-updates'), t('action:restart-xo-server')])
  })

  it('has no more actions menu', () => {
    expect(mountActions().findComponent(VtsActionsMenu).exists()).toBe(false)
  })
})

describe('when the actions do not fit', () => {
  it('moves the restart xo-server action into the more actions menu first', async () => {
    collapsedCount.value = 1

    const wrapper = mountActions()

    await openMoreActions(wrapper)

    expect(findHeadBarActionLabels(wrapper)).toEqual([t('action:check-for-updates')])
    expect(findMenuEntries(wrapper)).toEqual([t('action:restart-xo-server')])
  })

  it('moves every action into the more actions menu', async () => {
    collapsedCount.value = 2

    const wrapper = mountActions()

    await openMoreActions(wrapper)

    expect(findHeadBarActionLabels(wrapper)).toEqual([])
    expect(findMenuEntries(wrapper)).toEqual([t('action:check-for-updates'), t('action:restart-xo-server')])
  })
})
