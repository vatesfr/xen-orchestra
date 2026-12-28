<template>
  <UiModal
    :accent="skipCleanup ? 'danger' : 'warning'"
    :icon="skipCleanup ? 'status:danger-picto' : 'status:warning-picto'"
    @confirm="emit('confirm')"
    @dismiss="emit('cancel')"
  >
    <template #title>
      {{
        skipCleanup
          ? t('modal:confirm-task-stop-cleanup?', { job: jobName })
          : t('modal:confirm-task-abort?', { job: jobName })
      }}
    </template>

    <template #content>
      {{ skipCleanup ? t('modal:task-stop-cleanup-message') : t('modal:task-abort-message') }}
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')">{{ t('action:go-back') }}</VtsOverlayCancelButton>
      <VtsOverlayConfirmButton>
        {{ skipCleanup ? t('action:stop-cleanup-now') : t('action:abort') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiModal>
</template>

<script lang="ts" setup>
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import { useI18n } from 'vue-i18n'

const { skipCleanup, jobName } = defineProps<{
  skipCleanup: boolean
  jobName: string
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()
</script>
