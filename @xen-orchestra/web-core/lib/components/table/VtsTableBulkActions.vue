<template>
  <UiTableActions ref="container" class="vts-table-bulk-actions">
    <template #title>
      <VtsResponsiveMenu
        v-if="collapsedActions.length > 0"
        :title="t('table-actions')"
        :section-title="t('actions')"
        placement="bottom-start"
      >
        <template #trigger="{ open, bindings }">
          <UiButton
            v-bind="bindings"
            variant="tertiary"
            accent="brand"
            size="medium"
            right-icon="fa:angle-right"
            @click="open($event)"
          >
            {{ t('table-actions') }}
          </UiButton>
        </template>
        <VtsActionItems :actions="collapsedActions" />
      </VtsResponsiveMenu>
      <UiActionsTitle v-else>{{ t('table-actions') }}</UiActionsTitle>
    </template>
    <div v-if="inlineActions.length > 0" ref="content" class="inline-actions">
      <template v-for="action of inlineActions" :key="action.label">
        <VtsResponsiveMenu v-if="action.children" :title="action.label" placement="bottom-start">
          <template #trigger="{ open, bindings }">
            <UiButton
              v-tooltip="action.hint"
              v-bind="bindings"
              variant="tertiary"
              :accent="action.buttonAccent"
              size="medium"
              :left-icon="action.icon"
              right-icon="fa:angle-down"
              :disabled="action.disabled"
              :restricted="action.restricted"
              :busy="action.busy"
              @click="open($event)"
            >
              {{ action.label }}
            </UiButton>
          </template>
          <MenuItem
            v-for="(child, childIndex) of action.children"
            :key="childIndex"
            :icon="child.icon"
            :disabled="child.disabled"
            :restricted="child.restricted"
            :busy="child.busy"
            :accent="child.accent ?? 'neutral'"
            :on-click="child.onClick"
          >
            {{ child.label }}
            <i v-if="child.hint && !child.restricted" class="em-dash-prefix">{{ child.hint }}</i>
          </MenuItem>
        </VtsResponsiveMenu>
        <UiButton
          v-else
          v-tooltip="action.hint"
          variant="tertiary"
          :accent="action.buttonAccent"
          size="medium"
          :left-icon="action.icon"
          :disabled="action.disabled"
          :restricted="action.restricted"
          :busy="action.busy"
          @click="action.onClick()"
        >
          {{ action.label }}
        </UiButton>
      </template>
    </div>
  </UiTableActions>
</template>

<script setup lang="ts">
import MenuItem from '@core/components/menu/MenuItem.vue'
import VtsActionItems from '@core/components/menu/VtsActionItems.vue'
import type { ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsResponsiveMenu from '@core/components/menu/VtsResponsiveMenu.vue'
import UiActionsTitle from '@core/components/ui/actions-title/UiActionsTitle.vue'
import UiButton, { type ButtonAccent } from '@core/components/ui/button/UiButton.vue'
import UiTableActions from '@core/components/ui/table-actions/UiTableActions.vue'
import { useCollapseOnOverflow } from '@core/composables/collapse-on-overflow.composable.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export type TableBulkAction = ActionItem & {
  pinned?: boolean
}

const { actions = [] } = defineProps<{
  actions?: TableBulkAction[]
}>()

const { t } = useI18n()

const uiStore = useUiStore()

const container = useTemplateRef('container')

const content = useTemplateRef('content')

const unpinnedActions = computed(() => actions.filter(action => !action.pinned))

const maxCollapsedCount = computed(
  () => unpinnedActions.value.length + (unpinnedActions.value.length < actions.length ? 1 : 0)
)

const { collapsedCount, reset } = useCollapseOnOverflow(container, content, maxCollapsedCount, {
  followContentWidth: true,
})

const collapsedActions = computed(() => {
  if (uiStore.isSmall || collapsedCount.value > unpinnedActions.value.length) {
    return actions
  }

  return collapsedCount.value === 0 ? [] : unpinnedActions.value.slice(-collapsedCount.value)
})

const inlineActions = computed(() =>
  actions
    .filter(action => !collapsedActions.value.includes(action))
    .map(action => {
      const buttonAccent: ButtonAccent =
        action.accent === 'danger' || action.accent === 'warning' ? action.accent : 'brand'

      return { ...action, buttonAccent }
    })
)

watch(
  () => actions.map(action => action.label).join(),
  () => reset()
)
</script>

<style lang="postcss" scoped>
.vts-table-bulk-actions {
  &:deep(.actions) {
    white-space: nowrap;
  }

  .inline-actions {
    display: flex;
    align-items: center;
    gap: 2.4rem;
  }
}
</style>
