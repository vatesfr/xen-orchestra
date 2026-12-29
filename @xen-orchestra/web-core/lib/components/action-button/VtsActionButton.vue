<template>
  <Teleport v-if="isInMenu || collapsedMenu" :to="collapsedMenu?.target" :disabled="isInMenu">
    <MenuItem :accent="menuItemAccent" :icon :disabled :restricted :busy :on-click="handleMenuItemClick">
      <slot />
      <i v-if="disabled && hint && !restricted" class="em-dash-prefix">{{ hint }}</i>
    </MenuItem>
  </Teleport>
  <UiButton
    v-else-if="!isCollapsed"
    v-tooltip="disabled && hint ? hint : false"
    size="medium"
    :variant
    :accent
    :left-icon="icon"
    :disabled="disabled || (busy && isBusyHidden)"
    :restricted
    :busy="busy && !isBusyHidden"
    @click="onClick?.()"
  >
    <span v-if="reservedLabels" class="labels">
      <span v-for="label of reservedLabels" :key="label" :data-label="label" class="reserved-label" />
      <span><slot /></span>
    </span>
    <slot v-else />
  </UiButton>
</template>

<script lang="ts" setup>
import type { MenuItemAccent } from '@core/components/menu/MenuItem.vue'
import MenuItem from '@core/components/menu/MenuItem.vue'
import UiButton, { type ButtonAccent, type ButtonVariant } from '@core/components/ui/button/UiButton.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import type { IconName } from '@core/icons'
import { IK_HIDE_ACTION_BUTTON_BUSY, IK_IN_MENU, IK_PANEL_ACTIONS } from '@core/utils/injection-keys.util.ts'
import { useCurrentElement } from '@vueuse/core'
import { computed, inject, toValue } from 'vue'

const { accent, busy, onClick } = defineProps<{
  variant: ButtonVariant
  accent: ButtonAccent
  icon?: IconName
  disabled?: boolean
  restricted?: boolean
  busy?: boolean
  hint?: string
  reservedLabels?: string[]
  onClick?: () => unknown
}>()

defineSlots<{
  default(): any
}>()

const isInMenu = inject(IK_IN_MENU, false)

const isBusyHidden = inject(IK_HIDE_ACTION_BUTTON_BUSY, false)

const panelActions = isInMenu ? undefined : inject(IK_PANEL_ACTIONS, undefined)

const isCollapsed = panelActions?.register(useCurrentElement()) ?? false

const collapsedMenu = computed(() => (toValue(isCollapsed) ? panelActions?.menu.value : undefined))

const menuItemAccent = computed<MenuItemAccent>(() => (accent === 'brand' ? 'neutral' : accent))

async function handleMenuItemClick() {
  await onClick?.()

  collapsedMenu.value?.close()
}
</script>

<style lang="postcss" scoped>
.labels {
  display: inline-grid;

  > * {
    grid-area: 1 / 1;
  }
}

.reserved-label {
  visibility: hidden;

  &::before {
    content: attr(data-label);
  }
}
</style>
