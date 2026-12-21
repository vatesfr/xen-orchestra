<template>
  <UiDrawer novalidate @dismiss="emit('cancel')" @confirm="handleConfirm()">
    <template #title>{{ t('action:edit-cluster') }}</template>

    <template #content>
      <ClusterFormFields :bindings :tags="clusterTags" />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ t('action:save') }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script setup lang="ts">
import ClusterFormFields from '@/modules/kubernetes/components/form/create-cluster/ClusterFormFields.vue'
import { useCreateKubernetesClusterForm } from '@/modules/kubernetes/form/create-cluster/use-create-kubernetes-cluster-form.ts'
import type { KubernetesClusterEditPayload } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-edit.job.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { kubernetesTagsToStrings } from '@/modules/kubernetes/utils/kubernetes-tags.util.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { cluster } = defineProps<{
  cluster: XoKubernetesCluster
}>()

const emit = defineEmits<{
  cancel: []
  confirm: [payload: KubernetesClusterEditPayload]
}>()

const { t } = useI18n()

const clusterTags = computed(() => kubernetesTagsToStrings(cluster.tags))

const { bindings, validateAndBuildEditPayload } = useCreateKubernetesClusterForm(() => cluster)

async function handleConfirm() {
  const payload = await validateAndBuildEditPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>
