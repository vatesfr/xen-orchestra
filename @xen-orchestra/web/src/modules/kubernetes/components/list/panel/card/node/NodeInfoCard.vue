<template>
  <UiPanelCard class="node-info-card">
    <UiPanelCardTitle
      :id="node.id"
      size="medium"
      :label="node.name"
      :to="nodeRoute"
      :icon="nodeIcon"
      :icon-tooltip="currentOperation"
    />
    <VtsCardRowList class="content">
      <VtsCardRowKeyValue>
        <template #key>{{ t('node-name') }}</template>
        <template #value>{{ node.node_name }}</template>
        <template v-if="node.node_name" #addons>
          <VtsCopyButton :value="node.node_name" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('status') }}</template>
        <template #value>
          <KubernetesStatus :status="readyStatus" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('status:paused') }}</template>
        <template #value>
          <KubernetesPausedStatus :paused="node.is_reconciliation_paused" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('version') }}</template>
        <template #value>{{ node.version }}</template>
        <template v-if="node.version" #addons>
          <VtsCopyButton :value="node.version" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('role') }}</template>
        <template #value>
          <div class="value">
            <VtsIcon
              v-if="isControlPlaneNode(node)"
              v-tooltip="t('control-plane')"
              name="status:primary-circle"
              size="medium"
            />
            {{ roleLabel }}
          </div>
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('vm') }}</template>
        <template #value>
          <div v-if="vm" class="value">
            <UiLink
              size="small"
              :to="{ name: '/vm/[id]/dashboard', params: { id: vm.id } }"
              :icon="vmIcon"
              :icon-tooltip="vmIconTooltip"
            >
              {{ vm.name_label }}
            </UiLink>
          </div>
          <template v-else>{{ node.vm_id }}</template>
        </template>
        <template v-if="vmLabel" #addons>
          <VtsCopyButton :value="vmLabel" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('cluster') }}</template>
        <template #value>
          <div class="value">
            <UiLink size="small" :to="clusterRoute" :icon="clusterIcon" :icon-tooltip="clusterIconTooltip">
              {{ clusterLabel }}
            </UiLink>
          </div>
        </template>
        <template #addons>
          <VtsCopyButton :value="clusterLabel" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script setup lang="ts">
import KubernetesPausedStatus from '@/modules/kubernetes/components/KubernetesPausedStatus.vue'
import KubernetesStatus from '@/modules/kubernetes/components/KubernetesStatus.vue'
import { useXoKubernetesClusterOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-operation-label.composable.ts'
import { useXoKubernetesNodeCluster } from '@/modules/kubernetes/composables/xo-kubernetes-node-cluster.composable.ts'
import { useXoKubernetesNodeUtils } from '@/modules/kubernetes/composables/xo-kubernetes-node-utils.composable.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { getKubernetesClusterIcon } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import {
  getKubernetesNodeIcon,
  isControlPlaneNode,
  nodeReadyStatus,
} from '@/modules/kubernetes/utils/kubernetes-node.util.ts'
import { getKubernetesNodeRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import { useXoVmOperationLabel } from '@/modules/vm/composables/xo-vm-operation-label.composable.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { node } = defineProps<{
  node: XoKubernetesNode
}>()

const { t } = useI18n()

const nodeRoute = computed(() => getKubernetesNodeRoute(node.id))

const readyStatus = computed(() => nodeReadyStatus(node))

const { roleLabels } = useXoKubernetesNodeUtils()

const roleLabel = computed(() => roleLabels.value[node.role])

const { cluster, clusterRoute, clusterLabel, currentOperation } = useXoKubernetesNodeCluster(() => node)

const nodeIcon = computed(() => getKubernetesNodeIcon(node, cluster.value))

const { getClusterIconTooltip } = useXoKubernetesClusterOperationLabel()

const clusterIcon = computed(() => getKubernetesClusterIcon(cluster.value))

const clusterIconTooltip = computed(() => getClusterIconTooltip(cluster.value))

const { getVmById } = useXoVmCollection()

const vm = computed(() => getVmById(node.vm_id))

const { getVmIconTooltip } = useXoVmOperationLabel()

const vmIcon = computed(() => getVmIcon(vm.value))

const vmIconTooltip = computed(() => getVmIconTooltip(vm.value))

const vmLabel = computed(() => vm.value?.name_label ?? node.vm_id)
</script>

<style scoped lang="postcss">
.node-info-card {
  .content {
    .value {
      display: flex;
      align-items: center;
      gap: 0.8rem;
    }
  }
}
</style>
