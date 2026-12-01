<template>
  <VtsOverlayButton
    variant="primary"
    :accent
    :disabled
    :type="onClick ? 'button' : 'submit'"
    v-on="onClick ? { click: () => emit('click') } : {}"
  >
    <slot />
  </VtsOverlayButton>
</template>

<script lang="ts" setup>
import VtsOverlayButton from '@core/components/overlay/VtsOverlayButton.vue'
import type { ButtonAccent } from '@core/components/ui/button/UiButton.vue'

const { onClick } = defineProps<{
  onClick?: () => void
  accent?: ButtonAccent
  disabled?: boolean
}>()

const emit = defineEmits<{
  click: []
}>()

defineSlots<{
  default(): any
}>()
</script>
