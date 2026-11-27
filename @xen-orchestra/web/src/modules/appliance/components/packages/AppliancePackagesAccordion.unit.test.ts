import AppliancePackagesAccordion from '@/modules/appliance/components/packages/AppliancePackagesAccordion.vue'
import type { AppliancePackage } from '@/modules/appliance/types/appliance-package.type.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mount } from '@vue/test-utils'

const PACKAGES: AppliancePackage[] = [
  { name: 'xo-server', installedVersion: '5.100.0', availableVersion: '5.101.0' },
  { name: 'xo-web', installedVersion: undefined, availableVersion: '5.101.0' },
  { name: 'xo-legacy', installedVersion: '1.0.0', availableVersion: undefined },
  { name: 'xoa-updater', installedVersion: '2.0.0', availableVersion: '2.0.0' },
]

function mountAccordion(packages: AppliancePackage[] = PACKAGES) {
  return mount(AppliancePackagesAccordion, { props: { packages }, global: createGlobalTestConfig() })
}

function findPackages(packages: AppliancePackage[] = PACKAGES) {
  return mountAccordion(packages)
    .findAll('.package')
    .map(row => ({
      name: row.get('dt').text(),
      installed: row.find('.installed').exists() ? row.get('.installed').text() : undefined,
      arrow: row.find('.arrow').exists(),
      available: row.find('.available').exists() ? row.get('.available').text() : undefined,
    }))
}

it('shows its title', () => {
  expect(mountAccordion().get('.ui-accordion-item-title').text()).toBe(t('appliance:packages'))
})

it('is collapsed by default', () => {
  expect(mountAccordion().get('.trigger').attributes('aria-expanded')).toBe('false')
})

it('lists the packages to update first, each group in the order it received', () => {
  const packages: AppliancePackage[] = [
    { name: 'xoa-updater', installedVersion: '2.0.0', availableVersion: '2.0.0' },
    { name: 'node', installedVersion: '22.0.0', availableVersion: '22.1.0' },
    { name: 'xo-web', installedVersion: undefined, availableVersion: '5.101.0' },
    { name: 'npm', installedVersion: '10.0.0', availableVersion: '10.1.0' },
  ]

  expect(findPackages(packages).map(({ name }) => name)).toEqual(['node', 'npm', 'xoa-updater', 'xo-web'])
})

it('shows the installed version, an arrow and the available one of an updated package', () => {
  expect(findPackages()[0]).toEqual({ name: 'xo-server', installed: '5.100.0', arrow: true, available: '5.101.0' })
})

it('shows only the available version, without arrow, when the installed version is unknown', () => {
  expect(findPackages()[1]).toEqual({ name: 'xo-web', installed: undefined, arrow: false, available: '5.101.0' })
})

it('shows only the installed version of a package that has no available version', () => {
  expect(findPackages()[2]).toEqual({ name: 'xo-legacy', installed: '1.0.0', arrow: false, available: undefined })
})

it('shows only the installed version of a package that is up to date', () => {
  expect(findPackages()[3]).toEqual({ name: 'xoa-updater', installed: '2.0.0', arrow: false, available: undefined })
})
