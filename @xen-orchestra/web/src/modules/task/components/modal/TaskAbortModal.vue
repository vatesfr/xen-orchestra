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
          ? t('modal:confirm-task-stop-cleanup?', { job: name })
          : t('modal:confirm-task-abort?', { job: name })
      }}
    </template>

    <template #content>
      {{ message }}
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
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { skipCleanup, isBackupRun, name } = defineProps<{
  skipCleanup: boolean
  isBackupRun: boolean
  name: string
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()

const message = computed(() => {
  if (skipCleanup) {
    return t('modal:task-stop-cleanup-message')
  }

  return isBackupRun ? t('modal:task-abort-message') : t('modal:task-abort-message:task')
})
</script>
