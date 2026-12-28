<template>
  <div :class="uiStore.isSmall ? 'mobile' : undefined" class="vts-layout-console">
    <slot />
    <UiCard v-if="$slots.actions" class="card">
      <slot name="actions" />
    </UiCard>
  </div>
</template>

<script lang="ts" setup>
import UiCard from '@core/components/ui/card/UiCard.vue'
import { useUiStore } from '@core/stores/ui.store.ts'

defineSlots<{
  default(): any
  actions?(): any
}>()

const uiStore = useUiStore()
</script>

<style lang="postcss" scoped>
.vts-layout-console {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  gap: 0.8rem;
  padding: 0.8rem;

  &.mobile {
    flex-direction: column;
  }

  .card {
    height: fit-content;
    gap: 1.6rem;
    padding: 1.6rem;
    width: 43rem;
  }
}
</style>
