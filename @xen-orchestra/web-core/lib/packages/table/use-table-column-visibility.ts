import type { TableColumnVisibility } from '@core/packages/table/types.ts'
import { useLocalStorage } from '@vueuse/core'
import { type Ref, ref } from 'vue'

export function createTableColumnVisibility(hiddenColumnIds: Ref<Set<string>> = ref(new Set())): TableColumnVisibility {
  return {
    hiddenColumnIds,
    setVisible(columnId, visible) {
      if (visible) {
        hiddenColumnIds.value.delete(columnId)
      } else {
        hiddenColumnIds.value.add(columnId)
      }
    },
  }
}

export function useTableColumnVisibility(id: string): TableColumnVisibility {
  return createTableColumnVisibility(useLocalStorage(`${id}.hidden-columns`, new Set<string>()))
}
