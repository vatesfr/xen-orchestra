<!-- v1 -->
<template>
  <button
    :id="wrapperController?.id"
    :aria-describedby="wrapperController?.describedBy"
    :class="className"
    :disabled
    class="ui-input-tag"
    type="button"
  >
    <div class="content">
      <slot />
    </div>
    <VtsIcon v-if="isSuccessIconVisible" name="status:success-circle" size="medium" />
    <VtsIcon class="icon" name="fa:tags" size="medium" />
  </button>
</template>

<script lang="ts" setup>
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import type { InputAccent } from '@core/components/ui/input/UiInput.vue'
import {
  INPUT_WRAPPER_ACCENTS,
  useInputWrapperController,
} from '@core/composables/input-wrapper-controller.composable.ts'
import { toVariants } from '@core/utils/to-variants.util.ts'
import { computed } from 'vue'

const { accent: rawAccent, disabled } = defineProps<{
  accent: InputAccent
  disabled?: boolean
}>()

defineSlots<{
  default?(): any
}>()

const { wrapperController, accent } = useInputWrapperController({
  accent: () => rawAccent,
  accents: INPUT_WRAPPER_ACCENTS,
})

const className = computed(() => toVariants({ accent: accent.value, disabled }))

const isSuccessIconVisible = computed(() => accent.value === 'success')
</script>

<style lang="postcss" scoped>
.ui-input-tag {
  display: flex;
  align-items: center;
  gap: 1.6rem;
  width: 100%;
  min-height: 4rem;
  padding: 0.7rem 1.6rem;
  border-radius: 0.4rem;
  border-width: 0.1rem;
  border-style: solid;
  border-color: var(--idle-color);
  background-color: var(--color-neutral-background-primary);
  cursor: pointer;
  text-align: start;

  .content {
    flex: 1;
    min-width: 0;
  }

  .icon {
    color: var(--color-brand-txt-base);
  }

  &:hover {
    border-color: var(--hover-color);
  }

  &:active {
    border-color: var(--active-color);
  }

  &:focus-visible {
    outline: none;
    padding: 0.6rem 1.5rem;
    border-color: var(--selected-color);
    border-width: 0.2rem;
  }

  &.accent--neutral {
    --idle-color: var(--color-neutral-txt-secondary);
    --hover-color: var(--color-brand-txt-hover);
    --active-color: var(--color-brand-txt-active);
    --selected-color: var(--color-brand-txt-base);
  }

  &.accent--success {
    --idle-color: var(--color-success-txt-base);
    --hover-color: var(--color-success-txt-hover);
    --active-color: var(--color-success-txt-active);
    --selected-color: var(--color-success-txt-base);
  }

  &.accent--warning {
    --idle-color: var(--color-warning-txt-base);
    --hover-color: var(--color-warning-txt-hover);
    --active-color: var(--color-warning-txt-active);
    --selected-color: var(--color-warning-txt-base);
  }

  &.accent--danger {
    --idle-color: var(--color-danger-txt-base);
    --hover-color: var(--color-danger-txt-hover);
    --active-color: var(--color-danger-txt-active);
    --selected-color: var(--color-danger-txt-base);
  }

  /* DISABLED */

  &.disabled {
    border-color: var(--color-neutral-txt-secondary);
    background-color: var(--color-neutral-background-disabled);
    cursor: not-allowed;

    .icon {
      color: var(--color-neutral-txt-secondary);
    }
  }
}
</style>
