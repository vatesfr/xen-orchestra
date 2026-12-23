<template>
  <VtsHeaderCell class="vts-action-header-cell">
    <div v-if="hideableColumns.length > 0" class="content">
      <slot />
      <VtsTableProperties
        :properties="hideableColumns"
        @toggle="(columnId, visible) => visibilityControl?.toggle(columnId, visible)"
        @show-all="visibilityControl?.showAll()"
        @hide-all="visibilityControl?.hideAll()"
      />
    </div>
    <slot v-else />
  </VtsHeaderCell>
</template>

<script lang="ts" setup>
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import { useColumnVisibilityControl } from '@core/packages/table'
import { computed } from 'vue'

defineSlots<{
  default(): any
}>()

const visibilityControl = useColumnVisibilityControl()

const hideableColumns = computed(() => visibilityControl?.columns.value ?? [])
</script>

<style lang="postcss" scoped>
.vts-action-header-cell {
  .content {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.8rem;
  }
}
</style>
