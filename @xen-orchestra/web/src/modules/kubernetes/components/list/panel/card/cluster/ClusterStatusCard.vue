<template>
  <UiPanelCard>
    <UiPanelCardTitle :label="t('status')" size="medium" />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('phase') }}</template>
        <template #value>
          <KubernetesStatus :status="cluster.phase" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('control-plane-initialized') }}</template>
        <template #value>
          <KubernetesStatus :status="isControlPlaneInitialized" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('infrastructure-provisioned') }}</template>
        <template #value>
          <KubernetesStatus :status="isInfrastructureProvisioned" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('status:paused') }}</template>
        <template #value>
          <KubernetesPausedStatus :paused="cluster.is_reconciliation_paused" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script setup lang="ts">
import KubernetesPausedStatus from '@/modules/kubernetes/components/KubernetesPausedStatus.vue'
import KubernetesStatus from '@/modules/kubernetes/components/KubernetesStatus.vue'
import { useXoKubernetesClusterUtils } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-utils.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { useI18n } from 'vue-i18n'

const { cluster } = defineProps<{
  cluster: XoKubernetesCluster
}>()

const { t } = useI18n()

const { isControlPlaneInitialized, isInfrastructureProvisioned } = useXoKubernetesClusterUtils(() => cluster)
</script>
