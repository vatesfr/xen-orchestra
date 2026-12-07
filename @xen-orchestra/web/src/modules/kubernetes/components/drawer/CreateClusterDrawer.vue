<template>
  <UiDrawer novalidate @dismiss="emit('cancel')" @confirm="handleConfirm()">
    <template #title>{{ t('action:create-new-cluster') }}</template>

    <template #content>
      <ClusterFormFields :bindings />
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />
      <VtsOverlayConfirmButton>{{ t('action:create') }}</VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script setup lang="ts">
import ClusterFormFields from '@/modules/kubernetes/components/form/create-cluster/ClusterFormFields.vue'
import { useCreateKubernetesClusterForm } from '@/modules/kubernetes/form/create-cluster/use-create-kubernetes-cluster-form.ts'
import type { KubernetesClusterCreatePayload } from '@/modules/kubernetes/jobs/xo-kubernetes-cluster-create.job.ts'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { useI18n } from 'vue-i18n'

const emit = defineEmits<{
  cancel: []
  confirm: [payload: KubernetesClusterCreatePayload]
}>()

const { t } = useI18n()

const { bindings, validateAndBuildPayload } = useCreateKubernetesClusterForm()

async function handleConfirm() {
  const payload = await validateAndBuildPayload()

  if (payload !== undefined) {
    emit('confirm', payload)
  }
}
</script>
