<template>
  <UiButton
    :accent="buttonAccent"
    :busy="isBusy"
    :disabled="disabled || isOverlayLocked"
    :variant
    size="medium"
    @click="trigger"
  >
    <slot />
  </UiButton>
</template>

<script lang="ts" setup>
import UiButton, { type ButtonAccent, type ButtonVariant } from '@core/components/ui/button/UiButton.vue'
import { useMapper } from '@core/packages/mapper'
import { useOverlayTrigger } from '@core/packages/overlay/use-overlay-trigger.ts'
import { IK_OVERLAY_ACCENT } from '@core/utils/injection-keys.util.ts'
import { computed, inject } from 'vue'

const { accent } = defineProps<{
  variant: ButtonVariant
  accent?: ButtonAccent
  disabled?: boolean
}>()

defineSlots<{
  default(): any
}>()

const { isBusy, isDisabled: isOverlayLocked, trigger } = useOverlayTrigger()

const overlayAccent = inject(IK_OVERLAY_ACCENT, undefined)

const overlayButtonAccent = useMapper(
  () => overlayAccent?.value,
  {
    info: 'brand',
    warning: 'warning',
    danger: 'danger',
  },
  'info'
)

const buttonAccent = computed(() => accent ?? overlayButtonAccent.value)
</script>
