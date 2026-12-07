<template>
  <UiPanelCard>
    <UiPanelCardTitle :label="t('networking')" size="medium" />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('control-plane-endpoint') }}</template>
        <template v-if="cluster.control_plane_endpoint" #value>{{ cluster.control_plane_endpoint }}</template>
        <template v-if="cluster.control_plane_endpoint" #addons>
          <VtsCopyButton :value="cluster.control_plane_endpoint" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('api-server-port') }}</template>
        <template #value>{{ cluster.api_server_port }}</template>
        <template #addons>
          <VtsCopyButton :value="String(cluster.api_server_port)" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue :values="podCidrBlocks">
        <template #key>{{ t('pod-cidr-blocks') }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue :values="serviceCidrBlocks">
        <template #key>{{ t('service-cidr-blocks') }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('service-domain') }}</template>
        <template v-if="cluster.service_domain" #value>{{ cluster.service_domain }}</template>
        <template v-if="cluster.service_domain" #addons>
          <VtsCopyButton :value="cluster.service_domain" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script setup lang="ts">
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { cluster } = defineProps<{
  cluster: XoKubernetesCluster
}>()

const { t } = useI18n()

const podCidrBlocks = computed(() => cluster.pod_cidr_blocks ?? [])

const serviceCidrBlocks = computed(() => cluster.service_cidr_blocks ?? [])
</script>
