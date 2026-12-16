import type { XenApiHost, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { differenceBy } from 'lodash-es'
import { type MaybeRefOrGetter, toValue, watch } from 'vue'

type ObjectRegistry<T> = {
  register: (object: T) => void
  unregister: (object: T) => void
}

export function useRegisteredObjects<T extends XenApiHost | XenApiVm>(
  objects: MaybeRefOrGetter<T[]>,
  ...registries: ObjectRegistry<T>[]
) {
  watch(
    () => toValue(objects),
    (currentObjects, previousObjects = []) => {
      differenceBy(currentObjects, previousObjects, 'uuid').forEach(object =>
        registries.forEach(registry => registry.register(object))
      )

      differenceBy(previousObjects, currentObjects, 'uuid').forEach(object =>
        registries.forEach(registry => registry.unregister(object))
      )
    },
    { immediate: true }
  )
}
