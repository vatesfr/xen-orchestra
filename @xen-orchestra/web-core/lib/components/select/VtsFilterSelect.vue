<template>
  <VtsDropdownSelect :id :icon class="vts-filter-select" size="small" variant="primary">
    <template #label>
      <slot />
    </template>
    <template #before>
      <div class="select-all-buttons">
        <UiButton accent="brand" size="small" variant="tertiary" @click="toggleSelectAll(true)">
          {{ t('action:select-all') }}
        </UiButton>
        <UiButton accent="brand" size="small" variant="tertiary" @click="toggleSelectAll(false)">
          {{ t('action:deselect-all') }}
        </UiButton>
      </div>
    </template>
    <template #option="{ option }">
      <slot name="option" :option>
        <VtsOption :option />
      </slot>
    </template>
  </VtsDropdownSelect>
</template>

<script generic="TSelectId extends FormSelectId" lang="ts" setup>
import VtsDropdownSelect from '@core/components/select/VtsDropdownSelect.vue'
import VtsOption from '@core/components/select/VtsOption.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import type { IconName } from '@core/icons'
import { type FormSelect, type FormSelectId, type FormSelectIdToOption } from '@core/packages/form-select'
import { inject } from 'vue'
import { useI18n } from 'vue-i18n'

const { id } = defineProps<{
  id: TSelectId
  icon?: IconName
}>()

defineSlots<{
  default(): any
  option?(props: { option: FormSelectIdToOption<TSelectId> }): any
}>()

const { t } = useI18n()

const select = inject(id)

if (!select) {
  throw new Error(`No select configuration has been found for this ID`)
}

const { options } = select as FormSelect

function toggleSelectAll(value: boolean) {
  options.value.filter(option => !option.properties.disabled).forEach(option => option.toggleFlag('selected', value))
}
</script>

<style lang="postcss" scoped>
.select-all-buttons {
  display: flex;
  gap: 0.8rem;
  padding: 0.4rem;
  background: var(--color-neutral-background-secondary);
}
</style>
