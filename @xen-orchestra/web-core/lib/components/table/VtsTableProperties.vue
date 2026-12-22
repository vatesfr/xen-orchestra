<template>
  <UiButtonIcon
    ref="trigger"
    v-tooltip="{ placement: 'top', content: t('properties') }"
    :aria-controls="isOpen ? panelId : undefined"
    :aria-expanded="isOpen"
    :aria-label="t('properties')"
    :selected="isOpen"
    accent="brand"
    aria-haspopup="dialog"
    icon="action:more-actions"
    size="small"
    @click="toggleOpen()"
  />
  <Teleport to="body">
    <Transition :css="uiStore.isSmall" name="slide">
      <UiTableProperties
        v-if="isOpen"
        :id="panelId"
        ref="panel"
        :aria-modal="uiStore.isSmall ? 'true' : undefined"
        :class="{ mobile: uiStore.isSmall, 'in-current-overlay': isInCurrentOverlay }"
        :mobile="uiStore.isSmall"
        :properties="panelProperties"
        :style="uiStore.isSmall ? { transition: transformTransition } : undefined"
        class="vts-table-properties"
        @close="close(true)"
        @toggle="(id, visible) => emit('toggle', id, visible)"
        @show-all="emit('showAll')"
        @hide-all="emit('hideAll')"
      />
    </Transition>
  </Teleport>
</template>

<script lang="ts" setup>
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiTableProperties, { type TableProperty } from '@core/components/ui/table-properties/UiTableProperties.vue'
import { useMenuPopup } from '@core/composables/menu-popup.composable.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { PANEL_TRANSITION_DURATION } from '@core/stores/panel.store.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { unrefElement } from '@vueuse/core'
import { type ComponentPublicInstance, computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const { properties } = defineProps<{
  properties: TableProperty[]
}>()

const emit = defineEmits<{
  toggle: [id: string, visible: boolean]
  showAll: []
  hideAll: []
}>()

const { t } = useI18n()

const uiStore = useUiStore()

const panelId = useId()

const panelProperties = computed(() =>
  properties.map(property =>
    property.disabled ? { disabledReason: t('column-always-visible'), ...property } : property
  )
)

const transformTransition = `transform ${PANEL_TRANSITION_DURATION}ms`

const isOpen = ref(false)

const trigger = useTemplateRef('trigger')

const panel = useTemplateRef<ComponentPublicInstance>('panel')

const triggerElement = computed(() => unrefElement(trigger) as HTMLElement | undefined)

const panelElement = computed(() => unrefElement(panel) as HTMLElement | undefined)

const { isInCurrentOverlay, close } = useMenuPopup(() => (uiStore.isSmall ? undefined : panelElement.value), {
  isOpen,
  anchor: triggerElement,
  placement: 'bottom-end',
  closesOnClickOutside: true,
})

watch(
  () => uiStore.isSmall,
  () => close(panelElement.value?.contains(document.activeElement) === true)
)

async function toggleOpen() {
  if (isOpen.value) {
    close()
    return
  }

  isOpen.value = true

  await nextTick()
  panelElement.value?.focus()
}
</script>

<style lang="postcss" scoped>
.vts-table-properties {
  z-index: var(--z-index-popup);

  &.mobile {
    position: fixed;
    inset: 0;
    z-index: var(--z-index-panel);

    &.slide-enter-from,
    &.slide-leave-to {
      transform: translateX(100%);
    }
  }

  &.in-current-overlay {
    z-index: var(--z-index-overlay-popup);
  }
}
</style>
