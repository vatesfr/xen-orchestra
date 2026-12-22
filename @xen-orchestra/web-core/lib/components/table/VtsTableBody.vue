<template>
  <tbody ref="body">
    <tr v-if="columnWidths.length > 0" ref="columnSizerRow" aria-hidden="true">
      <td
        v-for="(width, index) of columnWidths"
        :key="index"
        :style="{ minWidth: flexibleColumns[index] ? '0px' : `${width}px` }"
        class="column-sizer"
      >
        <div
          v-if="flexibleColumns[index]"
          :style="{ gridTemplateColumns: `minmax(0, ${width}px)` }"
          class="preferred-width"
        />
      </td>
    </tr>
    <tr v-if="topSpacerHeight > 0" aria-hidden="true" :style="{ height: `${topSpacerHeight}px` }" />
    <template v-for="row of visibleRows" :key="row.id">
      <slot :item="row.item" />
    </template>
    <tr v-if="bottomSpacerHeight > 0" aria-hidden="true" :style="{ height: `${bottomSpacerHeight}px` }" />
  </tbody>
</template>

<script generic="TItem" lang="ts" setup>
import { useVirtualItems } from '@core/composables/virtual-items.composable.ts'
import { useWidestColumnWidths } from '@core/composables/widest-column-widths.composable.ts'
import type { CollectionItemId } from '@core/packages/collection'
import { useElementBounding } from '@vueuse/core'
import { computed, useTemplateRef } from 'vue'

const { items, getItemId } = defineProps<{
  items: TItem[]
  getItemId: (item: TItem) => CollectionItemId
}>()

defineSlots<{
  default?(props: { item: TItem }): any
}>()

const body = useTemplateRef('body')

const columnSizerRow = useTemplateRef('columnSizerRow')

const { width: availableWidth } = useElementBounding(() => body.value?.closest('table')?.parentElement, {
  windowScroll: false,
})

const { isVirtualized, startIndex, endIndex, topSpacerHeight, bottomSpacerHeight, getItemElements } = useVirtualItems(
  body,
  () => items.map(getItemId)
)

const visibleRows = computed(() =>
  items.slice(startIndex.value, endIndex.value).map(item => ({ item, id: getItemId(item) }))
)

const { columnWidths, flexibleColumns } = useWidestColumnWidths(
  () => (isVirtualized.value ? body.value : undefined),
  columnSizerRow,
  getItemElements,
  availableWidth
)
</script>

<style lang="postcss" scoped>
.column-sizer {
  box-sizing: border-box;
  padding: 0;
}

.preferred-width {
  display: grid;
}
</style>
