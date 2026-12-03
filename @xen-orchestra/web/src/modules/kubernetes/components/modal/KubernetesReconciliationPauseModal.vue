<template>
  <UiModal accent="warning" icon="status:warning-picto" @confirm="emit('confirm')" @dismiss="emit('cancel')">
    <template #title>
      {{ texts.title }}
    </template>

    <template #content>
      {{ texts.message }}
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')">{{ t('action:go-back') }}</VtsOverlayCancelButton>
      <VtsOverlayConfirmButton>
        {{ t('action:pause-reconciliation') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiModal>
</template>

<script lang="ts" setup>
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { object, name } = defineProps<{
  object: 'cluster' | 'node'
  name: string
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()

const texts = computed(() =>
  object === 'cluster'
    ? {
        title: t('modal:confirm-cluster-pause-reconciliation?', { cluster: name }),
        message: t('modal:cluster-pause-reconciliation-message'),
      }
    : {
        title: t('modal:confirm-node-pause-reconciliation?', { node: name }),
        message: t('modal:node-pause-reconciliation-message'),
      }
)
</script>
