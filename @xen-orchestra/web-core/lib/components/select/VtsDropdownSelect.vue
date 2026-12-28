<template>
  <div ref="rootRef" class="vts-dropdown-select">
    <UiDropdownButton ref="triggerRef" :disabled="isDisabled" :icon :selected="isOpen" :size :variant>
      <slot name="label">{{ selectedLabel }}</slot>
    </UiDropdownButton>

    <template v-if="isOpen">
      <VtsBackdrop />

      <UiDropdownList ref="dropdownRef" :style="floatingStyles" class="dropdown-list">
        <template v-if="slots.before" #before>
          <slot name="before" />
        </template>
        <template v-for="option of options" :key="option.id">
          <slot name="option" :option="option as FormSelectIdToOption<TSelectId>">
            <VtsOption :option />
          </slot>
        </template>
      </UiDropdownList>
    </template>
  </div>
</template>

<script generic="TSelectId extends FormSelectId" lang="ts" setup>
import VtsBackdrop from '@core/components/backdrop/VtsBackdrop.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import UiDropdownList from '@core/components/ui/dropdown/UiDropdownList.vue'
import UiDropdownButton, {
  type DropdownButtonSize,
  type DropdownButtonVariant,
} from '@core/components/ui/dropdown-button/UiDropdownButton.vue'
import type { IconName } from '@core/icons'
import {
  type FormSelect,
  type FormSelectId,
  type FormSelectIdToOption,
  useFormSelectController,
} from '@core/packages/form-select'
import { inject } from 'vue'

const { id } = defineProps<{
  id: TSelectId
  variant: DropdownButtonVariant
  size: DropdownButtonSize
  icon?: IconName
}>()

const slots = defineSlots<{
  label?(): any
  before?(): any
  option?(props: { option: FormSelectIdToOption<TSelectId> }): any
}>()

const select = inject(id)

if (!select) {
  throw new Error(`No select configuration has been found for this ID`)
}

const { options, selectedLabel, isDisabled } = select as FormSelect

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
