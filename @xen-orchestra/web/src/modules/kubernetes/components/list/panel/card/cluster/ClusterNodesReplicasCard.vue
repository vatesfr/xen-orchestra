<template>
  <UiPanelCard>
    <UiPanelCardTitle :label="title" size="medium" />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('desired') }}</template>
        <template #value>{{ nodesStatus.desired_replicas }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('kubernetes-node:status:ready') }}</template>
        <template #value>{{ nodesStatus.ready_replicas }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('up-to-date') }}</template>
        <template #value>{{ nodesStatus.up_to_date_replicas }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('available') }}</template>
        <template #value>{{ nodesStatus.available_replicas }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('total') }}</template>
        <template #value>{{ nodesStatus.replicas }}</template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script setup lang="ts">
import type { XoKubernetesNodesStatus } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { useI18n } from 'vue-i18n'

const { title, nodesStatus } = defineProps<{
  title: string
  nodesStatus: XoKubernetesNodesStatus
}>()

const { t } = useI18n()
</script>
