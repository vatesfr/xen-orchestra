<template>
  <MenuList v-if="sortControl" placement="bottom-start">
    <template #trigger="{ open, isOpen, bindings }">
      <UiColumnHeader
        :aria-sort="sortDisplay?.ariaSort"
        :button-attrs="{ ...bindings, onClick: (event: MouseEvent) => open(event) }"
        :icon="sortDisplay?.icon"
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
      :checked="option.isChecked"
      :on-click="() => sortControl?.sort(option.direction)"
      accent="neutral"
    >
      <UiRadioButton :model-value="sortDirection" :value="option.direction" accent="brand" inert />
      <VtsIcon :name="option.icon" size="medium" />
      {{ option.label }}
    </MenuItem>
  </MenuList>
  <UiColumnHeader v-else :interactive="false" class="vts-header-cell" v-bind="attrs">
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

const SORT_DISPLAYS: Record<ColumnSortDirection, { icon: IconName; ariaSort: 'ascending' | 'descending' }> = {
  asc: { icon: 'fa:arrow-down', ariaSort: 'ascending' },
  desc: { icon: 'fa:arrow-up', ariaSort: 'descending' },
}

const sortDisplay = computed(() => (sortDirection.value === undefined ? undefined : SORT_DISPLAYS[sortDirection.value]))

const sortOptions = computed(
  (): { direction: ColumnSortDirection; icon: IconName; label: string; isChecked: boolean }[] => [
    {
      direction: 'asc',
      icon: 'table:arrow-down-a-z',
      label: t('action:sort-ascending'),
      isChecked: sortDirection.value === 'asc',
    },
    {
      direction: 'desc',
      icon: 'table:arrow-up-z-a',
      label: t('action:sort-descending'),
      isChecked: sortDirection.value === 'desc',
    },
  ]
)
</script>

<style lang="postcss" scoped>
.vts-header-cell {
  max-width: 30rem;
}
</style>
