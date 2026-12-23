import type { TableColumnVisibility } from '@core/packages/table/types.ts'
import { useLocalStorage } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, type Ref, ref, shallowRef, toValue } from 'vue'

export function createTableColumnVisibility(savedColumnIds: Ref<Set<string>> = ref(new Set())): TableColumnVisibility {
  const hideableColumnIds = shallowRef<MaybeRefOrGetter<string[]>>()

  function isHideable(columnId: string) {
    return toValue(hideableColumnIds.value)?.includes(columnId) ?? true
  }

  return {
    hiddenColumnIds: computed(() => new Set([...savedColumnIds.value].filter(columnId => isHideable(columnId)))),
    setVisible(columnId, visible) {
      if (!isHideable(columnId)) {
        return
      }

      if (visible) {
        savedColumnIds.value.delete(columnId)
      } else {
        savedColumnIds.value.add(columnId)
      }
    },
    setHideableColumnIds(columnIds) {
      hideableColumnIds.value = columnIds
    },
  }
}

export function useTableColumnVisibility(id: string): TableColumnVisibility {
  return createTableColumnVisibility(useLocalStorage(`${id}.hidden-columns`, new Set<string>()))
}
