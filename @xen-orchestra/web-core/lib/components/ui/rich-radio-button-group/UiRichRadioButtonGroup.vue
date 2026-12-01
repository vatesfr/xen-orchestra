<!-- v1 -->
<template>
  <div class="ui-rich-radio-button-group">
    <div v-if="slots.label || label !== undefined" :id="labelId">
      <slot name="label">
        <UiLabel :accent="labelAccent">
          {{ label }}
        </UiLabel>
      </slot>
    </div>
    <div
      :aria-labelledby="slots.label || label !== undefined ? labelId : undefined"
      :class="{ vertical }"
      class="group"
      role="radiogroup"
    >
      <slot />
    </div>
    <slot v-if="slots.info || info !== undefined" name="info">
      <UiInfo accent="info">
        {{ info }}
      </UiInfo>
    </slot>
    <slot v-if="accent !== 'brand' && (slots.message || message !== undefined)" name="message">
      <UiInfo :accent>
        {{ message }}
      </UiInfo>
    </slot>
    <slot v-if="slots.disabledReason || disabledReason !== undefined" name="disabledReason">
      <UiInfo accent="locked">
        {{ disabledReason }}
      </UiInfo>
    </slot>
  </div>
</template>

<script setup lang="ts">
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiLabel from '@core/components/ui/label/UiLabel.vue'
import type { RichRadioButtonAccent } from '@core/components/ui/rich-radio-button/UiRichRadioButton.vue'
import { useDisabled } from '@core/composables/disabled.composable.ts'
import { computed, useId } from 'vue'

const { accent, disabled } = defineProps<{
  accent: RichRadioButtonAccent
  label?: string
  info?: string
  message?: string
  vertical?: boolean
  disabled?: boolean
  disabledReason?: string
}>()

const slots = defineSlots<{
  default(): any
  label?(): any
  info?(): any
  message?(): any
  disabledReason?(): any
}>()

useDisabled(() => disabled)

const labelId = useId()

const labelAccent = computed(() => (accent === 'brand' ? 'neutral' : accent))
</script>

<style scoped lang="postcss">
.ui-rich-radio-button-group {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;

  .group {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 0.8rem;

    &.vertical {
      grid-auto-flow: row;
    }
  }
}
</style>
