<template>
  <VtsSidePanel :has-selection="!!cluster" @close="emit('close')">
    <template v-if="cluster" #actions>
      <ClusterUpgradeButton :cluster />
      <ClusterEditButton :cluster />
    </template>
    <template v-if="cluster" #more-actions>
      <ClusterActions :cluster :exclude="{ edit: true }" />
    </template>
    <template v-if="cluster">
      <ClusterInfoCard :cluster />
      <ClusterStatusCard :cluster />
      <ClusterNetworkingCard :cluster />
      <ClusterNodesReplicasCard :title="t('control-plane-replicas')" :nodes-status="cluster.control_plane_status" />
      <ClusterNodesReplicasCard :title="t('worker-replicas')" :nodes-status="cluster.worker_status" />
    </template>
  </VtsSidePanel>
</template>

<script setup lang="ts">
import ClusterActions from '@/modules/kubernetes/components/actions/ClusterActions.vue'
import ClusterEditButton from '@/modules/kubernetes/components/actions/edit-cluster/ClusterEditButton.vue'
import ClusterUpgradeButton from '@/modules/kubernetes/components/actions/upgrade-cluster/ClusterUpgradeButton.vue'
import ClusterInfoCard from '@/modules/kubernetes/components/list/panel/card/cluster/ClusterInfoCard.vue'
import ClusterNetworkingCard from '@/modules/kubernetes/components/list/panel/card/cluster/ClusterNetworkingCard.vue'
import ClusterNodesReplicasCard from '@/modules/kubernetes/components/list/panel/card/cluster/ClusterNodesReplicasCard.vue'
import ClusterStatusCard from '@/modules/kubernetes/components/list/panel/card/cluster/ClusterStatusCard.vue'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  cluster?: XoKubernetesCluster
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
</script>
