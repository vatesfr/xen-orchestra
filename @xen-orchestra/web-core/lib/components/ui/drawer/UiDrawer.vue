<template>
  <form novalidate class="ui-drawer" @click.self="emit('dismiss')" @submit.prevent="emit('confirm')">
    <aside
      ref="dialog"
      :aria-labelledby="slots.title || title !== undefined ? titleId : undefined"
      aria-modal="true"
      :class="{ wide: size === 'wide' }"
      class="drawer"
      role="dialog"
      tabindex="-1"
    >
      <div class="header">
        <div v-if="slots.title || title !== undefined" :id="titleId" class="typo-h4">
          <slot name="title">
            {{ title }}
          </slot>
        </div>
        <UiButtonIcon
          v-if="onDismiss"
          :target-scale="2"
          icon="action:close-cancel-clear"
          accent="brand"
          size="small"
          @click="emit('dismiss')"
        />
      </div>
      <div class="content">
        <slot name="content" />
      </div>
      <VtsButtonGroup v-if="slots.buttons" no-stack class="buttons">
        <slot name="buttons" />
      </VtsButtonGroup>
    </aside>
  </form>
</template>

<script lang="ts" setup>
import VtsButtonGroup from '@core/components/button-group/VtsButtonGroup.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import { useOverlayEscape } from '@core/packages/overlay/use-overlay-escape.ts'
import { useOverlayFocus } from '@core/packages/overlay/use-overlay-focus.ts'
import { useId, useTemplateRef } from 'vue'

// size: wide for content that needs the page's width (a table, a trace's
// steps), half the page otherwise
const { size = 'default' } = defineProps<{
  title?: string
  size?: 'default' | 'wide'
  onDismiss?: () => any
}>()

const emit = defineEmits<{
  confirm: []
  dismiss: []
}>()

const slots = defineSlots<{
  content(): any
  title?(): any
  buttons?(): any
}>()

useOverlayEscape(() => emit('dismiss'))

useOverlayFocus(useTemplateRef('dialog'))

const titleId = useId()
</script>

<style lang="postcss" scoped>
.ui-drawer {
  position: fixed;
  display: flex;
  inset: 0;
  justify-content: flex-end;
  align-items: stretch;

  .drawer {
    display: flex;
    flex-direction: column;
    min-width: 100%;
    max-width: 100%;
    min-height: 100dvh;
    background-color: var(--color-neutral-background-secondary);
    outline: none;

    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1.6rem;
      background-color: var(--color-neutral-background-primary);
      border-block-end: 0.1rem solid var(--color-neutral-border);
    }

    .content {
      overflow: auto;
      flex: 1;
      padding: 2.4rem;
    }

    .buttons {
      margin-block-start: auto;
      padding: 1.6rem;
      background-color: var(--color-neutral-background-primary);
      border-block-start: 0.1rem solid var(--color-neutral-border);
    }

    @media (--medium-or-large) {
      min-width: 50%;
      max-width: 50%;
      border-inline-start: 0.1rem solid var(--color-neutral-border);

      &.wide {
        min-width: min(120rem, 90%);
        max-width: min(120rem, 90%);
      }
    }
  }
}

/* dark themes: the body in the cards' color, as the forms of a page are,
   not the black of the page behind the cards */
:global(:root.dark .ui-drawer .drawer) {
  background-color: var(--color-neutral-background-primary);
}
</style>
