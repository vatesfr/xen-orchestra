<template>
  <div class="backup-job-review-target-backup-repository">
    <UiSubtitle>{{ t('backup-repositories') }}</UiSubtitle>
    <VtsTabularKeyValueList>
      <ReviewRow
        v-if="hasTargetProxy"
        :label="t('target-proxy')"
        :value="targetProxy?.name"
        :overridden="overridden.targetProxy"
      />
      <ReviewRow :label="t('scope-type')" :value="scopeTypeLabel" :overridden="overridden.backupRepositoryScopeType" />
      <ReviewRow v-if="form.formData.backupRepositoryScopeType === 'manual'" :label="t('scope-preview')">
        <BackupJobReviewScopePreview
          :items="selectedBackupRepositoryItems"
          :count-label="t('n-brs', { n: selectedBackupRepositoryItems.length })"
          :added-ids="selectionChanges?.addedIds"
          :deleted-label="deletedLabel"
        />
      </ReviewRow>
    </VtsTabularKeyValueList>
    <VtsQueryBuilderPreview
      v-if="form.formData.backupRepositoryScopeType === 'smart'"
      :filter="form.formData.backupRepositoryFilter"
      :schema="form.backupRepositorySchema"
      :items="matchedBackupRepositoryItems"
      :count-label="t('n-brs', { n: matchedBackupRepositoryItems.length })"
      :overridden="saved?.backupRepositoryScopeType === 'smart' && overridden.backupRepositoryFilter"
    />
    <VtsTabularKeyValueList>
      <ReviewRow
        v-if="hasRetentionStrategy"
        :label="t('backup-distribution-strategy')"
        :value="distributionLabel"
        :overridden="overridden.backupDistribution"
      />
      <ReviewRow
        :label="t('minimum-backups-to-retain')"
        :value="form.formData.exportRetention?.toString()"
        :overridden="overridden.exportRetention"
      />
      <template v-if="hasRetentionStrategy">
        <ReviewRow :label="t('long-term-retention')">
          <div class="lines">
            <span v-for="line of longTermRetentionLines" :key="line.label" class="line">
              {{ line.label }}
              <UiOverridden v-if="line.overridden">{{ t('overridden') }}</UiOverridden>
            </span>
          </div>
        </ReviewRow>
        <ReviewRow v-if="hasStrictGfs" :label="t('enforce-strict-gfs-hierarchy')" :overridden="overridden.strictGfs">
          <VtsStatus :status="form.formData.strictGfs" />
        </ReviewRow>
        <ReviewRow :label="t('merge-backups-synchronously')" :overridden="overridden.mergeBackupsSynchronously">
          <VtsStatus :status="form.formData.mergeBackupsSynchronously" />
        </ReviewRow>
      </template>
    </VtsTabularKeyValueList>
  </div>
</template>

<script lang="ts" setup>
import BackupJobReviewScopePreview from '@/modules/backup-job/components/form/review/BackupJobReviewScopePreview.vue'
import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import type {
  BackupJobTargetBackupRepositoryForm,
  BackupJobTargetBackupRepositoryFormData,
} from '@/modules/backup-job/form/target/use-backup-job-target-backup-repository-form.ts'
import { LONG_TERM_RETENTION_FIELDS } from '@/modules/backup-job/utils/backup-job-long-term-retention.util.ts'
import { useXoProxyCollection } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import ReviewRow from '@/shared/components/review/ReviewRow.vue'
import VtsQueryBuilderPreview from '@core/components/query-builder/VtsQueryBuilderPreview.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import UiOverridden from '@core/components/ui/overridden/UiOverridden.vue'
import UiSubtitle from '@core/components/ui/subtitle/UiSubtitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form, saved } = defineProps<{
  form: BackupJobTargetBackupRepositoryForm
  saved?: BackupJobTargetBackupRepositoryFormData
  hasTargetProxy: boolean
  hasRetentionStrategy: boolean
  hasStrictGfs: boolean
}>()

const { t } = useI18n()

const { overridden, getSelectionChanges } = useBackupJobReviewChanges(
  () => form.formData,
  () => saved
)

const selectionChanges = computed(() => getSelectionChanges('backupRepositoryScopeType', 'backupRepositoryIds'))

const deletedLabel = computed(() =>
  selectionChanges.value?.deletedCount ? t('n-brs-deleted', { n: selectionChanges.value.deletedCount }) : undefined
)

const { matchedBackupRepositoryItems, selectedBackupRepositoryItems } = form

const { useGetProxyById } = useXoProxyCollection()

const targetProxy = useGetProxyById(() => form.formData.targetProxy)

const scopeTypeLabel = computed(() => form.getScopeTypeLabel(form.formData.backupRepositoryScopeType))

const distributionLabel = computed(() => form.getDistributionLabel(form.formData.backupDistribution))

const longTermRetentionLines = computed(() =>
  LONG_TERM_RETENTION_FIELDS.map(
    ({ period, retention, keep }) =>
      [
        period,
        form.formData[retention],
        form.formData[keep],
        overridden.value[retention] || overridden.value[keep],
      ] as const
  )
    .filter(([, retention]) => retention !== undefined && retention > 0)
    .map(([period, retention, keep, isOverridden]) => ({
      label: t('long-term-retention:row', {
        count: retention,
        period: t(`long-term-retention:${period}`),
        keep: form.getKeepLabel(period, keep),
      }),
      overridden: isOverridden,
    }))
)
</script>

<style lang="postcss" scoped>
.backup-job-review-target-backup-repository {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;

  .lines {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .line {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem 1.6rem;
  }
}
</style>
