import AppLayout from '@/layouts/AppLayout.vue'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

mockXoRoutes()

const PAGE_CONTENT = 'Page content'

const STUBS = { ApplianceUpgradeBanner: true, OsUpgradeBanner: true }

async function mountLayoutWithoutUi() {
  const router = createTestRouter()

  await router.push({ name: '/(site)/vms', query: { ui: '0' } })

  return mount(AppLayout, {
    slots: { default: PAGE_CONTENT },
    global: createGlobalTestConfig({ router, stubs: STUBS }),
  })
}

async function mountLayoutOnAdminPage() {
  const router = createTestRouter()

  await router.push({ name: '/admin/user-management/users', query: { ui: '0' } })

  const replace = vi.spyOn(router, 'replace').mockResolvedValue(undefined)

  const wrapper = mount(AppLayout, {
    slots: { default: PAGE_CONTENT },
    global: createGlobalTestConfig({ router, stubs: STUBS }),
  })

  return { wrapper, replace }
}

it('holds the page behind a loader until the current user is known', async () => {
  currentUserMock.currentUser.value = undefined

  const wrapper = await mountLayoutWithoutUi()

  expect(findStateHeroTypes(wrapper)).toEqual(['busy'])
  expect(wrapper.text()).not.toContain(PAGE_CONTENT)

  currentUserMock.setAdmin(false)
  await nextTick()

  expect(findStateHeroTypes(wrapper)).toEqual([])
  expect(wrapper.text()).toContain(PAGE_CONTENT)
})

it('holds the page behind a loader until the privileges of a non-admin user are known', async () => {
  currentUserMock.setAdmin(false)
  currentUserMock.arePrivilegesReady.value = false

  const wrapper = await mountLayoutWithoutUi()

  expect(findStateHeroTypes(wrapper)).toEqual(['busy'])
  expect(wrapper.text()).not.toContain(PAGE_CONTENT)

  currentUserMock.arePrivilegesReady.value = true
  await nextTick()

  expect(findStateHeroTypes(wrapper)).toEqual([])
  expect(wrapper.text()).toContain(PAGE_CONTENT)
})

it('shows the page to a non-admin user whose privileges cannot be fetched', async () => {
  currentUserMock.setAdmin(false)
  currentUserMock.arePrivilegesReady.value = false
  currentUserMock.hasPrivilegeFetchError.value = true

  const wrapper = await mountLayoutWithoutUi()

  expect(wrapper.text()).toContain(PAGE_CONTENT)
})

it('sends a non-admin user out of the admin area without showing its page', async () => {
  currentUserMock.setAdmin(false)

  const { wrapper, replace } = await mountLayoutOnAdminPage()

  expect(replace).toHaveBeenCalledWith({ name: '/(site)/vms' })
  expect(wrapper.text()).not.toContain(PAGE_CONTENT)
})

it('shows the admin area to an admin', async () => {
  const { wrapper, replace } = await mountLayoutOnAdminPage()

  expect(replace).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain(PAGE_CONTENT)
})
