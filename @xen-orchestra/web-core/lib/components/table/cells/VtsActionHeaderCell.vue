<template>
  <VtsHeaderCell class="vts-action-header-cell">
    <div v-if="visibilityControl" class="content">
      <slot />
      <VtsTableProperties
        :properties
        @toggle="visibilityControl.toggle"
        @show-all="visibilityControl.showAll"
        @hide-all="visibilityControl.hideAll"
      />
    </div>
    <slot v-else />
  </VtsHeaderCell>
</template>

<script lang="ts" setup>
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import type { TableProperty } from '@core/components/ui/table-properties/UiTableProperties.vue'
import { useColumnVisibilityControl } from '@core/packages/table'
import { computed } from 'vue'

defineSlots<{
  default(): any
}>()

const visibilityControl = useColumnVisibilityControl()

const properties = computed(
  (): TableProperty[] =>
    visibilityControl?.columns.value.map(column => ({
      id: column.id,
      label: column.label,
      visible: column.visible,
      disabled: column.locked,
    })) ?? []
)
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
