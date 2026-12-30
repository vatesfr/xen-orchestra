import OsUpgradeBanner from '@/modules/xoa/components/OsUpgradeBanner.vue'
import { useXoLastPackageUpgrade } from '@/modules/xoa/composables/use-xo-last-package-upgrade.composable.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import VtsBanner from '@core/components/banner/VtsBanner.vue'
import { findAccentedInfos } from '@core-test/find-accented-labels.ts'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

const xoLastPackageUpgrade = mockedExport(useXoLastPackageUpgrade)

const isUpgradingPackages = ref(false)

beforeEach(() => {
  isUpgradingPackages.value = false
  xoLastPackageUpgrade.mockReturnValue({ isUpgradingPackages })
})

function mountBanner() {
  return mount(OsUpgradeBanner, { global: createGlobalTestConfig() })
}

it('shows nothing when no package is being upgraded', () => {
  expect(mountBanner().findComponent(VtsBanner).exists()).toBe(false)
})

it('tells the packages of the server are being upgraded', () => {
  isUpgradingPackages.value = true

  const wrapper = mountBanner()

  expect(wrapper.getComponent(VtsBanner).props('accent')).toBe('info')
  expect(findAccentedInfos(wrapper)).toEqual([{ label: t('os-updates:upgrade-in-progress-banner'), accent: 'info' }])
})
