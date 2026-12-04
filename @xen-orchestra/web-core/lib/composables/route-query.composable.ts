import { handleAdd } from '@core/composables/route-query/actions/handle-add.ts'
import { handleDelete } from '@core/composables/route-query/actions/handle-delete.ts'
import { handleSet } from '@core/composables/route-query/actions/handle-set.ts'
import { handleToggle } from '@core/composables/route-query/actions/handle-toggle.ts'
import type { Actions, Options, RouteQuery, Transformers } from '@core/composables/route-query/types.ts'
import { extendRef } from '@vueuse/core'
import { computed } from 'vue'
import { type LocationQueryValue, useRoute, useRouter } from 'vue-router'

// A repeated param (`?name=a&name=b`) is parsed by vue-router as an array, keep its first value
function toSingleQuery(value: LocationQueryValue | LocationQueryValue[] | undefined) {
  if (Array.isArray(value)) {
    return value.find(item => item !== null) ?? undefined
  }

  return value ?? undefined
}

export function useRouteQuery<TData extends string>(name: string): RouteQuery<TData>
export function useRouteQuery<TData extends string>(name: string, options: Options): RouteQuery<TData>
export function useRouteQuery<TData>(name: string, options: Options & Transformers<TData>): RouteQuery<TData>
export function useRouteQuery<TData>(name: string, options: Partial<Options & Transformers<TData>> = {}) {
  const router = useRouter()
  const route = useRoute()

  const {
    defaultQuery = '',
    toData = (query: string) => query as TData,
    toQuery = (data: TData) => data as string,
  } = options

  const source = computed<TData>({
    get() {
      return toData(toSingleQuery(route.query[name]) ?? defaultQuery)
    },
    set(newData) {
      const query = toQuery(newData)

      void router.replace({ query: { ...route.query, [name]: query === defaultQuery ? undefined : query } })
    },
  })

  const actions: Actions = {
    add: handleAdd.bind(null, source),
    delete: handleDelete.bind(null, source),
    set: handleSet.bind(null, source),
    toggle: handleToggle.bind(null, source),
  }

  return extendRef(source, actions) as unknown as RouteQuery<TData>
}
