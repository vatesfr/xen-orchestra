<!-- v4 -->
<template>
  <form
    :class="className"
    class="ui-modal"
    novalidate
    @mousedown="handleMousedown"
    @click.self="handleClick"
    @submit.prevent="emit('confirm')"
  >
    <div
      ref="dialog"
      :aria-labelledby="slots.title ? titleId : undefined"
      aria-modal="true"
      class="modal"
      role="dialog"
      tabindex="-1"
    >
      <UiButtonIcon
        v-if="onDismiss"
        :accent
        :target-scale="2"
        class="dismiss-button"
        icon="action:close-cancel-clear"
        size="medium"
        @click="emit('dismiss')"
      />
      <main class="main">
        <VtsIcon v-if="icon" :name="icon" class="icon" size="current" />
        <div v-if="slots.title" :id="titleId" class="typo-h4">
          <slot name="title" />
        </div>
        <div class="content">
          <slot name="content" />
        </div>
      </main>
      <VtsButtonGroup v-if="slots.buttons" class="buttons">
        <slot name="buttons" />
      </VtsButtonGroup>
    </div>
  </form>
</template>

<script lang="ts" setup>
import VtsButtonGroup from '@core/components/button-group/VtsButtonGroup.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import type { IconName } from '@core/icons'
import { useOverlayBackdrop } from '@core/packages/overlay/use-overlay-backdrop.ts'
import { useOverlayEscape } from '@core/packages/overlay/use-overlay-escape.ts'
import { useOverlayFocus } from '@core/packages/overlay/use-overlay-focus.ts'
import { IK_OVERLAY_ACCENT } from '@core/utils/injection-keys.util.ts'
import { toVariants } from '@core/utils/to-variants.util.ts'
import { computed, provide, useId, useTemplateRef } from 'vue'

export type ModalAccent = 'info' | 'warning' | 'danger'

const { accent } = defineProps<{
  accent: ModalAccent
  icon?: IconName
  onDismiss?: () => any
}>()

const emit = defineEmits<{
  confirm: []
  dismiss: []
}>()

const slots = defineSlots<{
  content(): any
  buttons?(): any
  title?(): any
}>()

useOverlayEscape(() => emit('dismiss'))

const { handleMousedown, handleClick } = useOverlayBackdrop(() => emit('dismiss'))

useOverlayFocus(useTemplateRef('dialog'))

const titleId = useId()

const className = computed(() => toVariants({ accent }))

provide(
  IK_OVERLAY_ACCENT,
  computed(() => accent)
)
</script>

<style lang="postcss" scoped>
.ui-modal {
  position: fixed;
  inset: 0;
  display: flex;
  justify-content: center;
  align-items: center;

  .modal {
    display: flex;
    flex-direction: column;
    min-width: min(40rem, calc(100% - 2rem));
    max-width: min(33vw, 55rem);
    max-height: min(90vh, 80rem);
    padding: 3.2rem 2.4rem 2.4rem;
    gap: 2.4rem;
    background-color: var(--color-neutral-background-secondary);
    border-radius: 1rem;
    border-width: 0.1rem;
    border-style: solid;
    outline: none;

    &:not(:has(.buttons)) {
      padding-bottom: 3.2rem;
    }

    .dismiss-button {
      position: absolute;
      top: 2.4rem;
      right: 2.4rem;
      z-index: 1;
    }

    &:not(:has(.icon)) .dismiss-button {
      top: 1rem;
      right: 1rem;
    }

    .main {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2.4rem;
      text-align: center;
      overflow: auto;
      overflow-wrap: break-word;

      .icon {
        font-size: 4.8rem;
      }

      .content {
        width: 100%;
        text-align: start;
      }
    }
  }

  &.accent--info {
    .modal {
      border-color: var(--color-info-item-base);
    }

    .main .icon {
      color: var(--color-info-txt-base);
    }
  }

  &.accent--warning {
    .modal {
      border-color: var(--color-warning-item-base);
    }

    .main .icon {
      color: var(--color-warning-txt-base);
    }
  }

  &.accent--danger {
    .modal {
      border-color: var(--color-danger-item-base);
    }

    .main .icon {
      color: var(--color-danger-txt-base);
    }
  }
}
</style>
