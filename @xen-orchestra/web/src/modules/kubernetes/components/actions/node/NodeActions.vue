<template>
  <VtsChangeStateMenuItem v-if="layout === 'change-state-submenu'">
    <NodeChangeStateActions :node />
  </VtsChangeStateMenuItem>
  <NodeCordonButton :node />
  <NodeUncordonButton :node />
  <NodeDrainButton :node />
</template>

<script lang="ts" setup>
import NodeChangeStateActions from '@/modules/kubernetes/components/actions/node/NodeChangeStateActions.vue'
import NodeCordonButton from '@/modules/kubernetes/components/actions/node/NodeCordonButton.vue'
import NodeDrainButton from '@/modules/kubernetes/components/actions/node/NodeDrainButton.vue'
import NodeUncordonButton from '@/modules/kubernetes/components/actions/node/NodeUncordonButton.vue'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsChangeStateMenuItem from '@core/components/menu/VtsChangeStateMenuItem.vue'

const { layout = 'change-state-submenu' } = defineProps<{
  node: XoKubernetesNode
  layout?: 'actions-only' | 'change-state-submenu'
}>()
</script>
