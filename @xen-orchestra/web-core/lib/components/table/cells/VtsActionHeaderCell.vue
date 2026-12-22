<template>
  <VtsHeaderCell class="vts-action-header-cell">
    <div v-if="visibilityControl" class="content">
      <slot />
      <VtsTableProperties
        :properties="visibilityControl.columns.value"
        @toggle="(columnId, visible) => visibilityControl?.toggle(columnId, visible)"
        @show-all="visibilityControl.showAll()"
        @hide-all="visibilityControl.hideAll()"
      />
    </div>
    <slot v-else />
  </VtsHeaderCell>
</template>

<script lang="ts" setup>
import VtsHeaderCell from '@core/components/table/cells/VtsHeaderCell.vue'
import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import { useColumnVisibilityControl } from '@core/packages/table'

defineSlots<{
  default(): any
}>()

const visibilityControl = useColumnVisibilityControl()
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
