<template>
  <div ref="rootRef" class="vts-dropdown-select">
    <UiDropdownButton ref="triggerRef" :variant :size :selected="isOpen">
      {{ selectedLabel }}
    </UiDropdownButton>

    <template v-if="isOpen">
      <VtsBackdrop />

      <UiDropdownList ref="dropdownRef" :style="floatingStyles" class="dropdown-list">
        <VtsOption v-for="option of formOptions" :key="option.id" :option />
      </UiDropdownList>
    </template>
  </div>
</template>

<script lang="ts" generic="TValue extends string" setup>
import VtsBackdrop from '@core/components/backdrop/VtsBackdrop.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import UiDropdownList from '@core/components/ui/dropdown/UiDropdownList.vue'
import UiDropdownButton, {
  type DropdownButtonSize,
  type DropdownButtonVariant,
} from '@core/components/ui/dropdown-button/UiDropdownButton.vue'
import { type FormSelect, useFormSelect, useFormSelectController } from '@core/packages/form-select'

export type DropdownSelectOption<TValue extends string> = { value: TValue; label: string }

const { options } = defineProps<{
  options: DropdownSelectOption<TValue>[]
  variant: DropdownButtonVariant
  size: DropdownButtonSize
}>()

const model = defineModel<TValue>({ required: true })

const select = useFormSelect(() => options, { model, option: { id: option => option.value, value: 'value' } })

const { options: formOptions, selectedLabel } = select

const { rootRef, triggerRef, dropdownRef, isOpen, floatingStyles } = useFormSelectController(select as FormSelect)
</script>

<style lang="postcss" scoped>
.vts-dropdown-select {
  display: inline-block;
}

.dropdown-list {
  max-height: 36.2rem;
  overflow: auto;
  z-index: var(--z-index-overlay-popup);
}
</style>
