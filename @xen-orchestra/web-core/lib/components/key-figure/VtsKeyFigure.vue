<template>
  <div class="vts-key-figure" :class="className">
    <span class="label typo-body-regular-small">{{ label }}</span>
    <div class="figure">
      <span v-if="slots.icon" class="icon">
        <slot name="icon" />
      </span>
      <span class="value" :class="valueFontClass">{{ value }}</span>
      <span v-if="unit !== undefined" class="unit typo-body-regular">{{ unit }}</span>
      <span v-if="reference !== undefined" class="reference typo-body-regular">{{ reference }}</span>
    </div>
    <span v-if="slots.footnote" class="footnote typo-body-regular-small">
      <slot name="footnote" />
    </span>
  </div>
</template>

<script lang="ts" setup>
import { toVariants } from '@core/utils/to-variants.util.ts'
import { computed } from 'vue'

export type KeyFigureAccent = 'neutral' | 'info' | 'success' | 'warning' | 'danger'
export type KeyFigureSize = 'small' | 'medium' | 'large'

// The value is already formatted by the caller: the component does not guess whether it is money, bytes or a count
const { accent, size, unit, reference } = defineProps<{
  label: string
  value: string | number
  accent: KeyFigureAccent
  size: KeyFigureSize
  unit?: string
  reference?: string | number
}>()

const slots = defineSlots<{
  icon?(): any
  footnote?(): any
}>()

const valueFontClasses: Record<KeyFigureSize, string> = {
  small: 'typo-h5',
  medium: 'typo-h3',
  large: 'typo-h2',
}

const valueFontClass = computed(() => valueFontClasses[size])
const className = computed(() => toVariants({ accent, size }))
</script>

<style lang="postcss" scoped>
.vts-key-figure {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  width: fit-content;

  .label,
  .footnote,
  .unit,
  .reference {
    color: var(--color-neutral-txt-secondary);
  }

  .figure {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
  }

  .reference::before {
    content: '/ ';
  }

  .icon {
    align-self: center;
    display: inline-flex;
  }

  .value {
    color: var(--color-neutral-txt-primary);
  }

  /* ACCENT */

  &.accent--info .value,
  &.accent--info .icon {
    color: var(--color-info-txt-base);
  }

  &.accent--success .value,
  &.accent--success .icon {
    color: var(--color-success-txt-base);
  }

  &.accent--warning .value,
  &.accent--warning .icon {
    color: var(--color-warning-txt-base);
  }

  &.accent--danger .value,
  &.accent--danger .icon {
    color: var(--color-danger-txt-base);
  }

  /* SIZE */

  &.size--small {
    gap: 0.2rem;
  }
}
</style>
