<template>
  <div class="vm-backup-archive-restore-download-files-step">
    <section class="section">
      <UiTitle>{{ t('source') }}</UiTitle>
      <VmBackupArchiveRestoreFormRow>
        <FormSelect v-bind="bindings.disk" />
        <FormSelect v-bind="bindings.partition" />
      </VmBackupArchiveRestoreFormRow>
      <UiInfo v-if="hasPartitionsError" accent="danger" wrap>{{ t('error-no-data') }}</UiInfo>
    </section>

    <section class="section">
      <UiTitle>{{ t('files') }}</UiTitle>
      <UiInfo accent="info" wrap>{{ t('open-a-folder-by-its-name') }}</UiInfo>
      <VmBackupArchiveRestoreFilesExplorer
        v-if="canBrowse && formData.diskId !== undefined"
        :key="`${formData.diskId}/${formData.partitionId}`"
        v-bind="bindings.selection"
        :archive-id="backupArchive.id"
        :disk-id="formData.diskId"
        :partition-id="formData.partitionId"
        :root-label
      />
    </section>

    <section class="section">
      <UiTitle>{{ t('archive') }}</UiTitle>
      <VmBackupArchiveRestoreRichRadioGroup v-bind="bindings.format" />
    </section>
  </div>
</template>

<script lang="ts" setup>
import VmBackupArchiveRestoreFilesExplorer from '@/modules/backup-archive/components/form/files/VmBackupArchiveRestoreFilesExplorer.vue'
import VmBackupArchiveRestoreRichRadioGroup from '@/modules/backup-archive/components/form/inputs/VmBackupArchiveRestoreRichRadioGroup.vue'
import VmBackupArchiveRestoreFormRow from '@/modules/backup-archive/components/form/VmBackupArchiveRestoreFormRow.vue'
import type { RestoreVmBackupArchiveDownloadFilesForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-download-files-form.ts'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { form } = defineProps<{
  form: RestoreVmBackupArchiveDownloadFilesForm
}>()

const { formData, bindings, backupArchive, hasPartitionsError, canBrowse, rootLabel } = form

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-download-files-step {
  display: flex;
  flex-direction: column;
  gap: 4.8rem;
  text-align: left;

  .section {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
  }
}
</style>
