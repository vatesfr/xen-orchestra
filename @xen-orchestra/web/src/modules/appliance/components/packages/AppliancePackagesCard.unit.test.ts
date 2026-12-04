import AppliancePackagesCard from '@/modules/appliance/components/packages/AppliancePackagesCard.vue'
import type { AppliancePackage } from '@/modules/appliance/types/appliance-package.type.ts'
import { findTitleLabel } from '@/test/find-card-title.ts'
import { findTableRows } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

const PACKAGES: AppliancePackage[] = [
  { name: 'xo-server', installedVersion: '5.100.0', availableVersion: '5.101.0' },
  { name: 'xo-web', installedVersion: undefined, availableVersion: '5.101.0' },
  { name: 'xo-legacy', installedVersion: '1.0.0', availableVersion: undefined },
  { name: 'xoa-updater', installedVersion: '2.0.0', availableVersion: '2.0.0' },
]

function mountCard(packages: AppliancePackage[] = PACKAGES, state: { busy?: boolean; error?: boolean } = {}) {
  return mount(AppliancePackagesCard, { props: { packages, ...state }, global: createGlobalTestConfig() })
}

it('shows its title', () => {
  expect(findTitleLabel(mountCard())).toBe(t('appliance:packages'))
})

it('lists each package with its versions, leaving a missing version empty', () => {
  expect(findTableRows(mountCard())).toEqual([
    ['xo-server', '5.100.0', '5.101.0'],
    ['xo-web', '', '5.101.0'],
    ['xo-legacy', '1.0.0', ''],
    ['xoa-updater', '2.0.0', '2.0.0'],
  ])
})

it('tells there is no package', () => {
  expect(mountCard([]).text()).toContain(t('no-data'))
})

it('does not tell there is no package while the updates are being checked', () => {
  expect(mountCard([], { busy: true }).text()).not.toContain(t('no-data'))
})

it('tells the packages could not be loaded when the check failed', () => {
  expect(mountCard([], { error: true }).text()).toContain(t('error-no-data'))
})
