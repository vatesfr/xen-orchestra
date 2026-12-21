<template>
  <VtsActionButton
    :hint="upgradeClusterErrorMessage"
    variant="tertiary"
    accent="brand"
    icon="fa:arrow-up"
    :disabled="!canUpgradeCluster"
    :restricted="isUpgradeClusterRestricted"
    :busy="isUpgradingCluster"
    @click="upgradeCluster()"
  >
    {{ t('action:upgrade') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useKubernetesClusterUpgrade } from '@/modules/kubernetes/composables/use-kubernetes-cluster-upgrade.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { cluster } = defineProps<{
  cluster: XoKubernetesCluster
}>()

const { t } = useI18n()

const {
  upgradeCluster,
  canUpgradeCluster,
  isUpgradingCluster,
  upgradeClusterErrorMessage,
  isUpgradeClusterRestricted,
} = useKubernetesClusterUpgrade(() => cluster)
</script>
