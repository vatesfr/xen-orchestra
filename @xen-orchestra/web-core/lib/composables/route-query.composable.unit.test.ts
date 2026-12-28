import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { flushPromises } from '@vue/test-utils'
import { useRoute, useRouter } from 'vue-router'

function mountRouteQuery() {
  const { result } = mountWithSetupResult(() => ({
    result: {
      query: useRouteQuery('filter', { defaultQuery: 'all' }),
      route: useRoute(),
      router: useRouter(),
    },
    render: () => null,
  }))

  return result
}

describe('useRouteQuery', () => {
  it('reads the default query without the route query param', () => {
    const { query } = mountRouteQuery()

    expect(query.value).toBe('all')
  })

  it('reads the route query param', async () => {
    const { query, router } = mountRouteQuery()

    await router.push({ query: { filter: 'running' } })

    expect(query.value).toBe('running')
  })

  it('reads the first value of a route query param given several times', async () => {
    const { query, router } = mountRouteQuery()

    await router.push({ query: { filter: [null, 'running', 'halted'] } })

    expect(query.value).toBe('running')
  })

  it.each([{ filter: null }, { filter: [null] }])(
    'reads the default query from a route query param without value ($filter)',
    async ({ filter }) => {
      const { query, router } = mountRouteQuery()

      await router.push({ query: { filter } })

      expect(query.value).toBe('all')
    }
  )

  it('stores the value in the route query param, and removes it for the default query', async () => {
    const { query, route } = mountRouteQuery()

    query.value = 'running'
    await flushPromises()

    expect(route.query.filter).toBe('running')

    query.value = 'all'
    await flushPromises()

    expect(route.query.filter).toBeUndefined()
  })
})
