import { createUseSubset } from '@core/packages/collection/create-use-subset.ts'
import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import type {
  Collection,
  CollectionItem,
  CollectionItemId,
  CollectionItemProperties,
  FlagRegistry,
  UseFlagReturn,
} from './types.ts'
import { useArrayFilter } from '@vueuse/core'
import { computed, type ComputedRef } from 'vue'

export function createCollection<
  TSource,
  TFlag extends string,
  TProperties extends CollectionItemProperties,
  TId extends CollectionItemId,
  $TItem extends CollectionItem<TSource, TFlag, TProperties, TId>,
>(items: ComputedRef<$TItem[]>, flagRegistry: FlagRegistry<TId, TFlag>): Collection<TSource, TFlag, TProperties, TId> {
  function useFlag(flag: TFlag): UseFlagReturn<TSource, TFlag, TProperties, TId> {
    flagRegistry.assertFlag(flag)

    const flaggedItems = useArrayFilter(items, item => item.flags[flag])

    const ids = computed<TId[]>(previousIds =>
      keepIfEqual(
        previousIds,
        flaggedItems.value.map(item => item.id)
      )
    )

    const count = computed(() => flaggedItems.value.length)

    const areAllOn = computed(() => count.value > 0 && count.value === items.value.length)

    const areSomeOn = computed(() => count.value > 0)

    const areNoneOn = computed(() => count.value === 0)

    const flaggedIds = computed(() => new Set(ids.value))

    function isOn(id: TId) {
      return flaggedIds.value.has(id)
    }

    function toggle(id: TId, shouldBeFlagged?: boolean) {
      flagRegistry.toggleFlag(id, flag, shouldBeFlagged)
    }

    function toggleAll(shouldBeFlagged = !areAllOn.value) {
      flagRegistry.toggleFlags(
        items.value.map(item => item.id),
        flag,
        shouldBeFlagged
      )
    }

    const useSubset = createUseSubset<TSource, TFlag, TProperties, TId>(flaggedItems, flagRegistry)

    return {
      items: flaggedItems,
      ids,
      count,
      areAllOn,
      areSomeOn,
      areNoneOn,
      isOn,
      toggle,
      toggleAll,
      useSubset,
    }
  }

  function toggleFlag(id: TId, flag: TFlag, shouldBeFlagged?: boolean) {
    flagRegistry.toggleFlag(id, flag, shouldBeFlagged)
  }

  const useSubset = createUseSubset<TSource, TFlag, TProperties, TId>(items, flagRegistry)

  const count = computed(() => items.value.length)

  return {
    items,
    count,
    useFlag,
    toggleFlag,
    useSubset,
  }
}
