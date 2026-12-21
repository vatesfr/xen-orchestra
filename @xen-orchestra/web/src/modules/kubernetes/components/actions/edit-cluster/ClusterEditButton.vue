<template>
  <VtsActionButton
    :hint="editClusterErrorMessage"
    variant="tertiary"
    accent="brand"
    icon="action:edit"
    :disabled="!canEditCluster"
    :restricted="isEditClusterRestricted"
    :busy="isEditingCluster"
    @click="editCluster()"
  >
    {{ t('action:edit-and-scale') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useKubernetesClusterEdit } from '@/modules/kubernetes/composables/use-kubernetes-cluster-edit.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { cluster } = defineProps<{
  cluster: XoKubernetesCluster
}>()

const { t } = useI18n()

const { editCluster, canEditCluster, isEditingCluster, editClusterErrorMessage, isEditClusterRestricted } =
  useKubernetesClusterEdit(() => cluster)
</script>
