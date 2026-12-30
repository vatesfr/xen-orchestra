import AdministrationMenu from '@/modules/admin/components/AdministrationMenu.vue'
import BetaBadge from '@/shared/components/BetaBadge.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { findLinks } from '@core-test/find-links.ts'
import { type DOMWrapper, mount } from '@vue/test-utils'

function mountMenu() {
  return mount(AdministrationMenu, { global: createGlobalTestConfig() })
}

function findSections(wrapper: ReturnType<typeof mountMenu>) {
  return wrapper.findAll('.menu-section')
}

function findSectionTitle(section: DOMWrapper<Element>) {
  return section.get('.section-title').text()
}

function findSection(wrapper: ReturnType<typeof mountMenu>, title: string) {
  return findSections(wrapper).find(section => findSectionTitle(section) === title)
}

function findBetaLinkHrefs(wrapper: ReturnType<typeof mountMenu>) {
  return wrapper
    .findAllComponents(UiLink)
    .filter(link => link.findComponent(BetaBadge).exists())
    .map(link => link.attributes('href'))
}

it('lists the V2V migration between backups and user management', () => {
  expect(findSections(mountMenu()).map(findSectionTitle)).toEqual([
    t('backup-and-replication'),
    t('v2v'),
    t('user-management'),
    t('settings'),
  ])
})

it('hides the appliance page, not the OS updates, from the settings section on a build from sources', () => {
  const section = findSection(mountMenu(), t('settings'))

  expect(section === undefined ? undefined : findLinks(section, 'a')).toEqual([
    [t('plugins'), '/admin/plugins'],
    [t('os-updates'), '/admin/settings/os-updates'],
  ])
})

it('links the V2V section to the migration wizard', () => {
  const section = findSection(mountMenu(), t('v2v'))

  expect(section === undefined ? undefined : findLinks(section, 'a')).toEqual([
    [t('migrate-vms'), '/admin/v2v/migrate'],
  ])
})

it('flags only the users, groups and roles pages as beta', () => {
  expect(findBetaLinkHrefs(mountMenu())).toEqual([
    '/admin/user-management/users',
    '/admin/user-management/groups',
    '/admin/user-management/roles',
  ])
})
