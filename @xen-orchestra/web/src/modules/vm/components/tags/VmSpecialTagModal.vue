<template>
  <VdfContentModal accent="warning" size="medium" @confirm="emit('confirm')" @dismiss="emit('cancel')">
    <template #title>{{ t('firewall') }}</template>

    <template #content>
      <div v-for="{ title, description } of warnings" :key="title">
        <strong>{{ title }}</strong>
        <p>{{ description }}</p>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')">{{ t('action:go-back') }}</VtsOverlayCancelButton>
      <VtsOverlayConfirmButton>{{ t('action:save') }}</VtsOverlayConfirmButton>
    </template>
  </VdfContentModal>
</template>

<script lang="ts" setup>
import VdfContentModal from '@/modules/vdf/components/VdfContentModal.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  warnings: { title: string; description: string }[]
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()
</script>
