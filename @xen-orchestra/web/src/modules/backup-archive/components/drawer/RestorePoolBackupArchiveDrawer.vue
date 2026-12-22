<template>
  <UiDrawer @confirm="handleConfirm()" @dismiss="emit('cancel')">
    <template #title>
      {{ t('action:restore-pool-metadata') }}
    </template>

    <template #content>
      <div class="restore-pool-backup-archive-drawer">
        <PoolBackupArchiveRestoreSummary :backup-archive />
        <FormSelect v-bind="poolSelectBindings" />
        <UiAlert accent="warning">{{ t('restore-pool-metadata-warning') }}</UiAlert>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')" />

      <VtsOverlayConfirmButton>
        {{ t('action:restore') }}
      </VtsOverlayConfirmButton>
    </template>
  </UiDrawer>
</template>

<script lang="ts" setup>
import PoolBackupArchiveRestoreSummary from '@/modules/backup-archive/components/form/PoolBackupArchiveRestoreSummary.vue'
import { useRestorePoolBackupArchiveForm } from '@/modules/backup-archive/form/restore/use-restore-pool-backup-archive-form.ts'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiDrawer from '@core/components/ui/drawer/UiDrawer.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  backupArchive: FrontXoPoolBackupArchive
}>()

const emit = defineEmits<{
  confirm: [poolId: FrontXoPool['id']]
  cancel: []
}>()

const { t } = useI18n()

const { poolSelectBindings, validateAndGetPoolId } = useRestorePoolBackupArchiveForm()

async function handleConfirm() {
  const poolId = await validateAndGetPoolId()

  if (poolId === undefined) {
    return
  }

  emit('confirm', poolId)
}
</script>

<style lang="postcss" scoped>
.restore-pool-backup-archive-drawer {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
