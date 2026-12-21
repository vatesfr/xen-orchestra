<template>
  <VtsTreeItem expanded :node-id="leaf.id">
    <UiTreeItemLabel :route="getKubernetesNodeRoute(leaf.data.id)" no-indent>
      {{ leaf.data.name }}
      <template #icon>
        <VtsIcon :name="nodeIcon" :tooltip="nodeIconTooltip" size="medium" />
      </template>
      <template #addons>
        <UiLoader
          v-if="removed || isChangingState"
          v-tooltip="{
            placement: 'top',
            content: operationLabel,
          }"
        />
        <VtsIcon
          v-if="isControlPlaneNode(leaf.data)"
          v-tooltip="t('control-plane')"
          name="status:primary-circle"
          size="medium"
        />
        <VtsActionsMenu :key="leaf.data.id" :disabled="removed" placement="bottom-start">
          <NodeActions :node="leaf.data" />
        </VtsActionsMenu>
      </template>
    </UiTreeItemLabel>
  </VtsTreeItem>
</template>

<script lang="ts" setup>
import NodeActions from '@/modules/kubernetes/components/actions/node/NodeActions.vue'
import { useXoKubernetesNodeCluster } from '@/modules/kubernetes/composables/xo-kubernetes-node-cluster.composable.ts'
import { useXoKubernetesNodeOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-node-operation-label.composable.ts'
import {
  getKubernetesNodeIcon,
  isControlPlaneNode,
  nodeIconState,
} from '@/modules/kubernetes/utils/kubernetes-node.util.ts'
import { getKubernetesNodeRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import type { KubernetesNodeLeaf } from '@/modules/treeview/types/tree.type.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import VtsTreeItem from '@core/components/tree/VtsTreeItem.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTreeItemLabel from '@core/components/ui/tree-item-label/UiTreeItemLabel.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { objectIcon, type ObjectState } from '@core/icons'
import { useMapper } from '@core/packages/mapper'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { leaf, removed } = defineProps<{
  leaf: KubernetesNodeLeaf
  removed: boolean
}>()

const { t } = useI18n()

const { cluster, isChangingState, currentOperation } = useXoKubernetesNodeCluster(() => leaf.data)

const { getNodeOperationLabel } = useXoKubernetesNodeOperationLabel()

const operationLabel = computed(() => (removed ? getNodeOperationLabel('deleting') : currentOperation.value))

const nodeIcon = computed(() =>
  removed ? objectIcon('kubernetes-node', 'busy') : getKubernetesNodeIcon(leaf.data, cluster.value)
)

const nodeIconTooltip = useMapper<ObjectState<'kubernetes-node'> | 'none', string>(
  () => (removed ? 'busy' : nodeIconState(leaf.data, cluster.value)),
  () => ({
    busy: operationLabel.value,
    cordoned: t('cordoned'),
    paused: t('reconciliation-paused'),
    none: '',
  }),
  'none'
)
</script>
