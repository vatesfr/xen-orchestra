<!-- v1 -->
<template>
  <div class="ui-checkbox-group">
    <slot v-if="slots.label || label !== undefined" name="label">
      <UiLabel :accent="labelAccent">
        {{ label }}
      </UiLabel>
    </slot>
    <div class="group" :class="{ vertical }">
      <slot />
    </div>
    <slot v-if="slots.info || info !== undefined" name="info">
      <UiInfo :accent="accent === 'brand' ? 'info' : accent">
        {{ info }}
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
import { useDisabled } from '@core/composables/disabled.composable.ts'
import { computed } from 'vue'

const { accent, disabled } = defineProps<{
  accent: 'brand' | 'warning' | 'danger'
  label?: string
  info?: string
  vertical?: boolean
  disabled?: boolean
  disabledReason?: string
}>()

const slots = defineSlots<{
  default(): any
  label?(): any
  info?(): any
  disabledReason?(): any
}>()

useDisabled(() => disabled)

const labelAccent = computed(() => (accent === 'brand' ? 'neutral' : accent))
</script>

<style scoped lang="postcss">
.ui-checkbox-group {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;

  .group {
    display: flex;
    gap: 6.4rem;

    &.vertical {
      flex-direction: column;
      gap: 0.8rem;
    }
  }
}
</style>
