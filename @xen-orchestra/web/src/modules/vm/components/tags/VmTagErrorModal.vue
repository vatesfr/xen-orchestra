<template>
  <VdfContentModal accent="danger" size="medium" @confirm="emit('confirm')" @dismiss="emit('confirm')">
    <template #title>{{ t('error') }}</template>

    <template #content>
      <div v-for="{ title, description } of errors" :key="title">
        <strong>{{ title }}</strong>
        <p>{{ description }}</p>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayConfirmButton>{{ t('action:close') }}</VtsOverlayConfirmButton>
    </template>
  </VdfContentModal>
</template>

<script lang="ts" setup>
import VdfContentModal from '@/modules/vdf/components/VdfContentModal.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  errors: { title: string; description: string }[]
}>()

const emit = defineEmits<{
  confirm: []
}>()

const { t } = useI18n()
</script>
