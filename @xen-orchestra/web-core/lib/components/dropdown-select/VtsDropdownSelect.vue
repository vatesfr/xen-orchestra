<template>
  <MenuList placement="bottom-end">
    <template #trigger="{ open, isOpen, bindings }">
      <UiDropdownButton v-bind="bindings" :variant :size :selected="isOpen" @click="open($event)">
        {{ selectedLabel }}
      </UiDropdownButton>
    </template>
    <MenuItem
      v-for="option in options"
      :key="option.value"
      :selected="option.value === model"
      accent="neutral"
      @click="model = option.value"
    >
      {{ option.label }}
    </MenuItem>
  </MenuList>
</template>

<script lang="ts" generic="TValue extends string" setup>
import MenuItem from '@core/components/menu/MenuItem.vue'
import MenuList from '@core/components/menu/MenuList.vue'
import UiDropdownButton, {
  type DropdownButtonSize,
  type DropdownButtonVariant,
} from '@core/components/ui/dropdown-button/UiDropdownButton.vue'
import { computed } from 'vue'

export type DropdownSelectOption<TValue extends string> = { value: TValue; label: string }

// Picks one of a few options from a dropdown button labelled with the selected one
const { options } = defineProps<{
  options: DropdownSelectOption<TValue>[]
  variant: DropdownButtonVariant
  size: DropdownButtonSize
}>()

const model = defineModel<TValue>({ required: true })

const selectedLabel = computed(() => options.find(option => option.value === model.value)?.label)
</script>
