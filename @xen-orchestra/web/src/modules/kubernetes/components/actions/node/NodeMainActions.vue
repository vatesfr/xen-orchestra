<template>
  <VtsChangeStateMenu v-if="!isCompact" placement="bottom-start">
    <NodeChangeStateActions :node />
  </VtsChangeStateMenu>
  <VtsActionsMenu :label="t('more-actions')" size="medium">
    <NodeActions :node :layout="isCompact ? 'change-state-submenu' : 'actions-only'" />
  </VtsActionsMenu>
</template>

<script lang="ts" setup>
import NodeActions from '@/modules/kubernetes/components/actions/node/NodeActions.vue'
import NodeChangeStateActions from '@/modules/kubernetes/components/actions/node/NodeChangeStateActions.vue'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import VtsChangeStateMenu from '@core/components/menu/VtsChangeStateMenu.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { IK_PANEL_ACTIONS_COMPACT } from '@core/utils/injection-keys.util.ts'
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  node: XoKubernetesNode
}>()

const { t } = useI18n()

const uiStore = useUiStore()

const arePanelActionsCompact = inject(
  IK_PANEL_ACTIONS_COMPACT,
  computed(() => false)
)

const isCompact = computed(() => uiStore.isSmall || arePanelActionsCompact.value)
</script>
