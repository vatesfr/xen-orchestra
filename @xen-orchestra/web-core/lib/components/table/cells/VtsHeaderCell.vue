<template>
  <MenuList v-if="sortControl" placement="bottom-start">
    <template #trigger="{ open, isOpen, bindings }">
      <UiColumnHeader
        :aria-sort="activeSortOption?.ariaSort"
        :button-attrs="{ ...bindings, onClick: (event: MouseEvent) => open(event) }"
        :icon="activeSortOption?.headerIcon"
        :selected="isOpen"
        class="vts-header-cell"
        interactive
        v-bind="attrs"
      >
        <slot />
      </UiColumnHeader>
    </template>
    <MenuItem
      v-for="option of sortOptions"
      :key="option.direction"
      :checked="option.direction === sortDirection"
      :on-click="() => sortControl?.sort(option.direction)"
      accent="neutral"
    >
      <UiRadioButton :model-value="sortDirection" :value="option.direction" accent="brand" inert />
      <VtsIcon :name="option.menuIcon" size="medium" />
      {{ option.label }}
    </MenuItem>
  </MenuList>
  <UiColumnHeader v-else class="vts-header-cell" v-bind="attrs">
    <slot />
  </UiColumnHeader>
</template>

<script lang="ts" setup>
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import MenuItem from '@core/components/menu/MenuItem.vue'
import MenuList from '@core/components/menu/MenuList.vue'
import UiColumnHeader from '@core/components/ui/column-header/UiColumnHeader.vue'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import type { IconName } from '@core/icons'
import { type ColumnSortDirection, useColumnSortControl } from '@core/packages/table'
import { computed, useAttrs } from 'vue'
import { useI18n } from 'vue-i18n'

defineOptions({
  inheritAttrs: false,
})

defineSlots<{
  default(): any
}>()

const attrs = useAttrs()

const { t } = useI18n()

const sortControl = useColumnSortControl()

const sortDirection = computed(() => sortControl?.direction.value)

const sortOptions = computed(
  (): {
    direction: ColumnSortDirection
    label: string
    menuIcon: IconName
    headerIcon: IconName
    ariaSort: 'ascending' | 'descending'
  }[] => [
    {
      direction: 'asc',
      label: t('action:sort-ascending'),
      menuIcon: 'table:arrow-down-a-z',
      headerIcon: 'fa:arrow-down',
      ariaSort: 'ascending',
    },
    {
      direction: 'desc',
      label: t('action:sort-descending'),
      menuIcon: 'table:arrow-up-z-a',
      headerIcon: 'fa:arrow-up',
      ariaSort: 'descending',
    },
  ]
)

const activeSortOption = computed(() => sortOptions.value.find(option => option.direction === sortDirection.value))
</script>

<style lang="postcss" scoped>
.vts-header-cell {
  max-width: 30rem;
}
</style>
