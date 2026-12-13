<template>
  <div class="backup-job-review-target">
    <VtsTabularKeyValueList v-if="form.hasStorageTargetChoice.value">
      <ReviewRow :label="t('storage-target')" :value="storageTargetsLabel" :overridden="overridden.storageTargets" />
    </VtsTabularKeyValueList>
    <BackupJobReviewTargetBackupRepository
      v-if="form.hasBackupRepositorySection.value"
      :form="form.backupRepository"
      :saved="saved?.backupRepository"
      :has-target-proxy="form.hasTargetProxy.value"
      :has-retention-strategy="form.hasRetentionStrategy.value"
      :has-strict-gfs="form.hasStrictGfs.value"
    />
    <BackupJobReviewTargetStorageRepository
      v-if="form.hasStorageRepositorySection.value"
      :form="form.storageRepository"
      :saved="saved?.storageRepository"
    />
    <BackupJobReviewTargetHealthCheck
      v-if="form.hasHealthCheckSection.value"
      :form="form.healthCheck"
      :saved="saved?.healthCheck"
    />
  </div>
</template>

<script lang="ts" setup>
import BackupJobReviewTargetBackupRepository from '@/modules/backup-job/components/form/review/BackupJobReviewTargetBackupRepository.vue'
import BackupJobReviewTargetHealthCheck from '@/modules/backup-job/components/form/review/BackupJobReviewTargetHealthCheck.vue'
import BackupJobReviewTargetStorageRepository from '@/modules/backup-job/components/form/review/BackupJobReviewTargetStorageRepository.vue'
import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import type { BackupJobTargetForm, BackupJobTargetFormData } from '@/modules/backup-job/form/use-backup-job-target-form.ts'
import ReviewRow from '@/shared/components/review/ReviewRow.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form, saved } = defineProps<{
  form: BackupJobTargetForm
  saved?: BackupJobTargetFormData
}>()

const { t } = useI18n()

const { overridden } = useBackupJobReviewChanges(
  () => form.formData,
  () => saved
)

const storageTargetsLabel = computed(() =>
  form.formData.storageTargets.map(target => form.getStorageTargetLabel(target)).join(', ')
)
</script>

<style lang="postcss" scoped>
.backup-job-review-target {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
