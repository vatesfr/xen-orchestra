import { useDefaultTab } from '@core/composables/default-tab.composable.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { useRoute, useRouter } from 'vue-router'

const emptyComponent = { render: () => null }

function mountDefaultTab() {
  localStorage.clear()

  const { result } = mountWithSetupResult(() => {
    const router = useRouter()

    router.addRoute({
      path: '/item/:id',
      name: '/item/[id]',
      component: emptyComponent,
      children: [
        { path: 'general', name: '/item/[id]/general', component: emptyComponent },
        { path: 'details', name: '/item/[id]/details', component: emptyComponent },
        { path: 'edit', name: '/item/[id]/edit', component: emptyComponent },
      ],
    })

    useDefaultTab('/item/[id]', 'general', { ignoredPages: ['edit'] })

    return { result: { route: useRoute(), router }, render: () => null }
  })

  return result
}

describe('useDefaultTab', () => {
  it('redirects the dispatcher route to the default tab', async () => {
    const { route, router } = mountDefaultTab()

    await router.push('/item/1')
    await flushPromises()

    expect(route.name).toBe('/item/[id]/general')
  })

  it('redirects the dispatcher route to the last visited tab', async () => {
    const { route, router } = mountDefaultTab()

    await router.push('/item/1/details')
    await router.push('/item/2')
    await flushPromises()

    expect(route.name).toBe('/item/[id]/details')
    expect(route.params.id).toBe('2')
  })

  it('keeps the last visited tab after an ignored page', async () => {
    const { route, router } = mountDefaultTab()

    await router.push('/item/1/details')
    await router.push('/item/1/edit')
    await router.push('/item/2')
    await flushPromises()

    expect(route.name).toBe('/item/[id]/details')
  })

  it('redirects to the default tab when only an ignored page was visited', async () => {
    const { route, router } = mountDefaultTab()

    await router.push('/item/1/edit')
    await router.push('/item/2')
    await flushPromises()

    expect(route.name).toBe('/item/[id]/general')
  })
})
