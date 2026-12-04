<template>
  <UiSubtitle>{{ t('general-information') }}</UiSubtitle>
  <VtsTabularKeyValueList>
    <ReviewRow
      :label="t('source-speed-limit')"
      :value="speedLimit"
      :overridden="overridden.maxExportRate"
    />
    <ReviewRow
      :label="t('vm-read-concurrency')"
      :value="form.formData.concurrency?.toString()"
      :overridden="overridden.concurrency"
    />
    <ReviewRow
      v-if="!isIncremental && !isMirror"
      :label="t('compression-type')"
      :value="compressionLabel"
      :overridden="overridden.compression"
    />
    <ReviewRow v-if="!isMirror" :label="t('offline-backup')" :overridden="overridden.offlineBackup">
      <VtsStatus :status="form.formData.offlineBackup" />
    </ReviewRow>
  </VtsTabularKeyValueList>

  <template v-if="isIncremental && !isMirror">
    <UiSubtitle>{{ t('incremental-specifics') }}</UiSubtitle>
    <VtsTabularKeyValueList>
      <ReviewRow :label="t('key-backup')" :value="keyBackupLabel" :overridden="overridden.keyBackup" />
      <BackupJobReviewCalendarRows
        v-if="form.bindings.keyBackup.modelValue === 'dynamic'"
        :month-days="form.bindings.keyBackupMonthDays"
        :week-days="form.bindings.keyBackupWeekDays"
        :hours="form.bindings.keyBackupHours"
        :month-days-overridden="wasKeyBackupDynamic && overridden.keyBackupMonthDays"
        :week-days-overridden="wasKeyBackupDynamic && overridden.keyBackupWeekDays"
        :hours-overridden="wasKeyBackupDynamic && overridden.keyBackupHours"
      />
      <ReviewRow :label="t('network-block-device-nbd')" :overridden="overridden.preferNbd">
        <VtsStatus :status="form.bindings.preferNbd.modelValue" />
      </ReviewRow>
      <ReviewRow
        v-if="form.bindings.preferNbd.modelValue"
        :label="t('nbd-concurrency-per-disk')"
        :value="form.formData.nbdConcurrency?.toString()"
        :overridden="wasNbdPreferred && overridden.nbdConcurrency"
      />
    </VtsTabularKeyValueList>
  </template>

  <template v-if="!isMirror && !form.formData.offlineBackup">
    <UiSubtitle>{{ t('snapshot') }}</UiSubtitle>
    <VtsTabularKeyValueList>
      <ReviewRow
        :label="t('snapshot-mode')"
        :value="snapshotModeLabel"
        :overridden="wasOnlineBackup && overridden.snapshotMode"
      />
      <ReviewRow
        :label="t('snapshot-synchronisation')"
        :value="snapshotSyncLabel"
        :overridden="wasOnlineBackup && (overridden.snapshotSync || overridden.snapshotSyncTag)"
      />
      <ReviewRow
        :label="t('minimum-snapshots-to-retain')"
        :value="form.formData.snapshotRetention?.toString()"
        :overridden="wasOnlineBackup && overridden.snapshotRetention"
      />
    </VtsTabularKeyValueList>
  </template>
</template>

<script lang="ts" setup>
import BackupJobReviewCalendarRows from '@/modules/backup-job/components/form/review/BackupJobReviewCalendarRows.vue'
import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import type {
  BackupJobTransferForm,
  BackupJobTransferFormData,
} from '@/modules/backup-job/form/use-backup-job-transfer-form.ts'
import ReviewRow from '@/shared/components/review/ReviewRow.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import UiSubtitle from '@core/components/ui/subtitle/UiSubtitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form, saved } = defineProps<{
  form: BackupJobTransferForm
  saved?: BackupJobTransferFormData
  isIncremental: boolean
  isMirror: boolean
}>()

const { t } = useI18n()

const { overridden } = useBackupJobReviewChanges(
  () => form.formData,
  () => saved
)

const wasKeyBackupDynamic = computed(() => saved?.keyBackup === 'dynamic')

const wasNbdPreferred = computed(() => saved?.preferNbd === true)

const wasOnlineBackup = computed(() => saved?.offlineBackup === false)

const speedLimit = computed(() =>
  form.bindings.maxExportRate.modelValue === undefined
    ? undefined
    : `${form.bindings.maxExportRate.modelValue} ${t('bytes:mibs')}`
)

const compressionLabel = computed(() => form.getCompressionLabel(form.formData.compression))

const keyBackupLabel = computed(() => form.getKeyBackupLabel(form.formData.keyBackup))

const snapshotModeLabel = computed(() => form.getSnapshotModeLabel(form.formData.snapshotMode))

const snapshotSyncLabel = computed(() => {
  const label = form.getSnapshotSyncLabel(form.formData.snapshotSync)

  return form.formData.snapshotSync === 'smart' && form.formData.snapshotSyncTag !== undefined
    ? `${label} (${form.formData.snapshotSyncTag})`
    : label
})
</script>
