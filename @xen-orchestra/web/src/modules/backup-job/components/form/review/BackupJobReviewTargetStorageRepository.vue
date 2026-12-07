<template>
  <div class="backup-job-review-target-storage-repository">
    <UiSubtitle>{{ t('storage-repositories') }}</UiSubtitle>
    <VtsTabularKeyValueList>
      <ReviewRow :label="t('scope-type')" :value="scopeTypeLabel" :overridden="overridden.storageRepositoryScopeType" />
      <ReviewRow v-if="form.formData.storageRepositoryScopeType === 'manual'" :label="t('scope-preview')">
        <BackupJobReviewScopePreview
          :items="selectedStorageRepositoryItems"
          :count-label="t('n-srs', { n: selectedStorageRepositoryItems.length })"
          :added-ids="selectionChanges?.addedIds"
          :deleted-label="deletedLabel"
        />
      </ReviewRow>
    </VtsTabularKeyValueList>
    <VtsQueryBuilderPreview
      v-if="form.formData.storageRepositoryScopeType === 'smart'"
      :filter="form.formData.storageRepositoryFilter"
      :schema="form.storageRepositorySchema"
      :items="matchedStorageRepositoryItems"
      :count-label="t('n-srs', { n: matchedStorageRepositoryItems.length })"
      :overridden="saved?.storageRepositoryScopeType === 'smart' && overridden.storageRepositoryFilter"
    />
    <VtsTabularKeyValueList>
      <ReviewRow
        :label="t('replica-distribution-strategy')"
        :value="distributionLabel"
        :overridden="overridden.replicaDistribution"
      />
      <ReviewRow
        :label="t('minimum-replicas-to-retain')"
        :value="form.formData.copyRetention?.toString()"
        :overridden="overridden.copyRetention"
      />
    </VtsTabularKeyValueList>
  </div>
</template>

<script lang="ts" setup>
import BackupJobReviewScopePreview from '@/modules/backup-job/components/form/review/BackupJobReviewScopePreview.vue'
import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import type {
  BackupJobTargetStorageRepositoryForm,
  BackupJobTargetStorageRepositoryFormData,
} from '@/modules/backup-job/form/target/use-backup-job-target-storage-repository-form.ts'
import ReviewRow from '@/shared/components/review/ReviewRow.vue'
import VtsQueryBuilderPreview from '@core/components/query-builder/VtsQueryBuilderPreview.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import UiSubtitle from '@core/components/ui/subtitle/UiSubtitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form, saved } = defineProps<{
  form: BackupJobTargetStorageRepositoryForm
  saved?: BackupJobTargetStorageRepositoryFormData
}>()

const { t } = useI18n()

const { overridden, getSelectionChanges } = useBackupJobReviewChanges(
  () => form.formData,
  () => saved
)

const selectionChanges = computed(() => getSelectionChanges('storageRepositoryScopeType', 'storageRepositoryIds'))

const deletedLabel = computed(() =>
  selectionChanges.value?.deletedCount ? t('n-srs-deleted', { n: selectionChanges.value.deletedCount }) : undefined
)

const { matchedStorageRepositoryItems, selectedStorageRepositoryItems } = form

const scopeTypeLabel = computed(() => form.getScopeTypeLabel(form.formData.storageRepositoryScopeType))

const distributionLabel = computed(() => form.getDistributionLabel(form.formData.replicaDistribution))
</script>

<style lang="postcss" scoped>
.backup-job-review-target-storage-repository {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
