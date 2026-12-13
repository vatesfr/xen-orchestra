import AppLayout from '@/layouts/AppLayout.vue'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { currentUserMock, mockXoCurrentUser } from '@/test/mock-xo-current-user.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

mockXoCurrentUser()
mockXoRoutes()

const PAGE_CONTENT = 'Page content'

const STUBS = { ApplianceUpgradeBanner: true }

beforeEach(() => {
  currentUserMock.reset()
})

async function mountLayoutWithoutUi() {
  const router = createTestRouter()

  await router.push({ name: '/(site)/vms', query: { ui: '0' } })

  return mount(AppLayout, {
    slots: { default: PAGE_CONTENT },
    global: createGlobalTestConfig({ router, stubs: STUBS }),
  })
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
