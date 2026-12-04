<template>
  <VtsHeadBarActions v-slot="{ isInline }" :actions="quickActions">
    <ClusterUpgradeButton v-if="isInline.upgrade" :cluster />
    <ClusterEditButton v-if="isInline.edit" :cluster />
    <VtsActionsMenu :label="t('more-actions')" size="medium">
      <ClusterUpgradeButton v-if="!isInline.upgrade" :cluster />
      <ClusterActions :cluster :exclude="isInline" />
    </VtsActionsMenu>
  </VtsHeadBarActions>
</template>

<script lang="ts" setup>
import ClusterActions from '@/modules/kubernetes/components/actions/ClusterActions.vue'
import ClusterEditButton from '@/modules/kubernetes/components/actions/edit-cluster/ClusterEditButton.vue'
import ClusterUpgradeButton from '@/modules/kubernetes/components/actions/upgrade-cluster/ClusterUpgradeButton.vue'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import type { KubernetesClusterQuickAction } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import VtsHeadBarActions from '@core/components/head-bar/VtsHeadBarActions.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  cluster: XoKubernetesCluster
}>()

const { t } = useI18n()

const quickActions: KubernetesClusterQuickAction[] = ['upgrade', 'edit']
</script>
