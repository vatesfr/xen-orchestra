<template>
  <div class="backup-job-review-target">
    <VtsTabularKeyValueList v-if="form.hasStorageTargetChoice.value">
      <ReviewRow
        :label="t('storage-target')"
        :value="storageTargetsLabel"
        :overridden="targetOverridden.storageTargets"
      />
    </VtsTabularKeyValueList>

    <template v-if="form.hasBackupRepositorySection.value">
      <UiSubtitle>{{ t('backup-repositories') }}</UiSubtitle>
      <VtsTabularKeyValueList>
        <ReviewRow
          v-if="form.hasTargetProxy.value"
          :label="t('target-proxy')"
          :value="targetProxy?.name"
          :overridden="backupRepositoryOverridden.targetProxy"
        />
        <ReviewRow
          :label="t('scope-type')"
          :value="backupRepositoryScopeTypeLabel"
          :overridden="backupRepositoryOverridden.backupRepositoryScopeType"
        />
        <ReviewRow
          v-if="backupRepository.formData.backupRepositoryScopeType === 'manual'"
          :label="t('scope-preview')"
        >
          <BackupJobReviewScopePreview
            :items="selectedBackupRepositoryItems"
            :count-label="t('n-brs', { n: selectedBackupRepositoryItems.length })"
            :added-ids="backupRepositoryChanges?.addedIds"
            :deleted-label="
              backupRepositoryChanges?.deletedCount
                ? t('n-brs-deleted', backupRepositoryChanges.deletedCount)
                : undefined
            "
          />
        </ReviewRow>
      </VtsTabularKeyValueList>
      <VtsQueryBuilderPreview
        v-if="backupRepository.formData.backupRepositoryScopeType === 'smart'"
        :filter="backupRepository.formData.backupRepositoryFilter"
        :schema="backupRepository.backupRepositorySchema"
        :items="matchedBackupRepositoryItems"
        :count-label="t('n-brs', { n: matchedBackupRepositoryItems.length })"
        :overridden="
          saved?.backupRepository.backupRepositoryScopeType === 'smart' &&
          backupRepositoryOverridden.backupRepositoryFilter
        "
      />
      <VtsTabularKeyValueList>
        <ReviewRow
          v-if="form.hasRetentionStrategy.value"
          :label="t('backup-distribution-strategy')"
          :value="backupDistributionLabel"
          :overridden="backupRepositoryOverridden.backupDistribution"
        />
        <ReviewRow
          :label="t('minimum-backups-to-retain')"
          :value="backupRepository.formData.exportRetention?.toString()"
          :overridden="backupRepositoryOverridden.exportRetention"
        />
        <template v-if="form.hasRetentionStrategy.value">
          <ReviewRow :label="t('long-term-retention')">
            <div class="lines">
              <span v-for="line of longTermRetentionLines" :key="line.label" class="line">
                {{ line.label }}
                <UiOverridden v-if="line.overridden">{{ t('overridden') }}</UiOverridden>
              </span>
            </div>
          </ReviewRow>
          <ReviewRow
            v-if="form.hasStrictGfs.value"
            :label="t('enforce-strict-gfs-hierarchy')"
            :overridden="backupRepositoryOverridden.strictGfs"
          >
            <VtsStatus :status="backupRepository.formData.strictGfs" />
          </ReviewRow>
          <ReviewRow
            :label="t('merge-backups-synchronously')"
            :overridden="backupRepositoryOverridden.mergeBackupsSynchronously"
          >
            <VtsStatus :status="backupRepository.formData.mergeBackupsSynchronously" />
          </ReviewRow>
        </template>
      </VtsTabularKeyValueList>
    </template>

    <template v-if="form.hasStorageRepositorySection.value">
      <UiSubtitle>{{ t('storage-repositories') }}</UiSubtitle>
      <VtsTabularKeyValueList>
        <ReviewRow
          :label="t('scope-type')"
          :value="storageRepositoryScopeTypeLabel"
          :overridden="storageRepositoryOverridden.storageRepositoryScopeType"
        />
        <ReviewRow
          v-if="storageRepository.formData.storageRepositoryScopeType === 'manual'"
          :label="t('scope-preview')"
        >
          <BackupJobReviewScopePreview
            :items="selectedStorageRepositoryItems"
            :count-label="t('n-srs', { n: selectedStorageRepositoryItems.length })"
            :added-ids="storageRepositoryChanges?.addedIds"
            :deleted-label="
              storageRepositoryChanges?.deletedCount
                ? t('n-srs-deleted', storageRepositoryChanges.deletedCount)
                : undefined
            "
          />
        </ReviewRow>
      </VtsTabularKeyValueList>
      <VtsQueryBuilderPreview
        v-if="storageRepository.formData.storageRepositoryScopeType === 'smart'"
        :filter="storageRepository.formData.storageRepositoryFilter"
        :schema="storageRepository.storageRepositorySchema"
        :items="matchedStorageRepositoryItems"
        :count-label="t('n-srs', { n: matchedStorageRepositoryItems.length })"
        :overridden="
          saved?.storageRepository.storageRepositoryScopeType === 'smart' &&
          storageRepositoryOverridden.storageRepositoryFilter
        "
      />
      <VtsTabularKeyValueList>
        <ReviewRow
          :label="t('replica-distribution-strategy')"
          :value="replicaDistributionLabel"
          :overridden="storageRepositoryOverridden.replicaDistribution"
        />
        <ReviewRow
          :label="t('minimum-replicas-to-retain')"
          :value="storageRepository.formData.copyRetention?.toString()"
          :overridden="storageRepositoryOverridden.copyRetention"
        />
      </VtsTabularKeyValueList>
    </template>

    <template v-if="form.hasHealthCheckSection.value">
      <UiSubtitle>{{ t('health-check') }}</UiSubtitle>
      <VtsTabularKeyValueList>
        <ReviewRow
          :label="t('enable-health-check')"
          :overridden="healthCheckOverridden.healthCheckEnabled"
        >
          <VtsStatus :status="healthCheck.formData.healthCheckEnabled" />
        </ReviewRow>
        <template v-if="healthCheck.formData.healthCheckEnabled">
          <ReviewRow
            :label="t('health-check-sr')"
            :value="healthCheckSrName"
            :overridden="wasHealthCheckEnabled && healthCheckOverridden.healthCheckSr"
          />
          <ReviewRow
            :label="t('timeout')"
            :value="healthCheckTimeout"
            :overridden="wasHealthCheckEnabled && healthCheckOverridden.healthCheckTimeout"
          />
          <ReviewRow
            :label="t('health-check-vm-tags')"
            :value="healthCheckVmTagsLabel"
            :overridden="wasHealthCheckEnabled && healthCheckOverridden.healthCheckVmTags"
          />
          <ReviewRow
            :label="t('health-check-frequency')"
            :value="healthCheckScheduleLabel"
            :overridden="wasHealthCheckEnabled && healthCheckOverridden.healthCheckSchedule"
          />
          <BackupJobReviewCalendarRows
            v-if="healthCheck.formData.healthCheckSchedule === 'dynamic'"
            :month-days="healthCheck.bindings.healthCheckMonthDays"
            :week-days="healthCheck.bindings.healthCheckWeekDays"
            :hours="healthCheck.bindings.healthCheckHours"
            :month-days-overridden="wasHealthCheckScheduleDynamic && healthCheckOverridden.healthCheckMonthDays"
            :week-days-overridden="wasHealthCheckScheduleDynamic && healthCheckOverridden.healthCheckWeekDays"
            :hours-overridden="wasHealthCheckScheduleDynamic && healthCheckOverridden.healthCheckHours"
          />
        </template>
      </VtsTabularKeyValueList>
    </template>
  </div>
</template>

<script lang="ts" setup>
import BackupJobReviewCalendarRows from '@/modules/backup-job/components/form/review/BackupJobReviewCalendarRows.vue'
import BackupJobReviewScopePreview from '@/modules/backup-job/components/form/review/BackupJobReviewScopePreview.vue'
import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import type { BackupJobTargetForm, BackupJobTargetFormData } from '@/modules/backup-job/form/use-backup-job-target-form.ts'
import { LONG_TERM_RETENTION_FIELDS } from '@/modules/backup-job/utils/backup-job-long-term-retention.util.ts'
import { useXoProxyCollection } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import ReviewRow from '@/shared/components/review/ReviewRow.vue'
import VtsQueryBuilderPreview from '@core/components/query-builder/VtsQueryBuilderPreview.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import UiOverridden from '@core/components/ui/overridden/UiOverridden.vue'
import UiSubtitle from '@core/components/ui/subtitle/UiSubtitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form, saved } = defineProps<{
  form: BackupJobTargetForm
  saved?: BackupJobTargetFormData
}>()

const { t } = useI18n()

const { backupRepository, storageRepository, healthCheck } = form

const { overridden: targetOverridden } = useBackupJobReviewChanges(
  () => form.formData,
  () => saved
)

const { overridden: backupRepositoryOverridden, getSelectionChanges: getBackupRepositorySelectionChanges } =
  useBackupJobReviewChanges(
    () => backupRepository.formData,
    () => saved?.backupRepository
  )

const { overridden: storageRepositoryOverridden, getSelectionChanges: getStorageRepositorySelectionChanges } =
  useBackupJobReviewChanges(
    () => storageRepository.formData,
    () => saved?.storageRepository
  )

const { overridden: healthCheckOverridden } = useBackupJobReviewChanges(
  () => healthCheck.formData,
  () => saved?.healthCheck
)

const wasHealthCheckEnabled = computed(() => saved?.healthCheck.healthCheckEnabled === true)

const wasHealthCheckScheduleDynamic = computed(
  () => wasHealthCheckEnabled.value && saved?.healthCheck.healthCheckSchedule === 'dynamic'
)

const backupRepositoryChanges = computed(() =>
  getBackupRepositorySelectionChanges('backupRepositoryScopeType', 'backupRepositoryIds')
)

const storageRepositoryChanges = computed(() =>
  getStorageRepositorySelectionChanges('storageRepositoryScopeType', 'storageRepositoryIds')
)

const { matchedBackupRepositoryItems, selectedBackupRepositoryItems } = backupRepository

const { matchedStorageRepositoryItems, selectedStorageRepositoryItems } = storageRepository

const { useGetProxyById } = useXoProxyCollection()

const targetProxy = useGetProxyById(() => backupRepository.formData.targetProxy)

const { getSrById } = useXoSrCollection()

const healthCheckSrName = computed(() =>
  healthCheck.formData.healthCheckSr === undefined
    ? undefined
    : getSrById(healthCheck.formData.healthCheckSr)?.name_label
)

const healthCheckTimeout = computed(() =>
  healthCheck.formData.healthCheckTimeout === undefined
    ? undefined
    : `${healthCheck.formData.healthCheckTimeout} ${t('cron:unit:minute')}`
)

const healthCheckVmTagsLabel = computed(() =>
  healthCheck.formData.healthCheckVmTags.length === 0 ? t('all-vms') : healthCheck.formData.healthCheckVmTags.join(', ')
)

const backupRepositoryScopeTypeLabel = computed(() =>
  backupRepository.getScopeTypeLabel(backupRepository.formData.backupRepositoryScopeType)
)

const backupDistributionLabel = computed(() =>
  backupRepository.getDistributionLabel(backupRepository.formData.backupDistribution)
)

const storageRepositoryScopeTypeLabel = computed(() =>
  storageRepository.getScopeTypeLabel(storageRepository.formData.storageRepositoryScopeType)
)

const replicaDistributionLabel = computed(() =>
  storageRepository.getDistributionLabel(storageRepository.formData.replicaDistribution)
)

const healthCheckScheduleLabel = computed(() => healthCheck.getScheduleLabel(healthCheck.formData.healthCheckSchedule))

const storageTargetsLabel = computed(() =>
  form.formData.storageTargets.map(target => form.getStorageTargetLabel(target)).join(', ')
)

const longTermRetentionLines = computed(() =>
  LONG_TERM_RETENTION_FIELDS.map(
    ({ period, retention, keep }) =>
      [
        period,
        backupRepository.formData[retention],
        backupRepository.formData[keep],
        backupRepositoryOverridden.value[retention] || backupRepositoryOverridden.value[keep],
      ] as const
  )
    .filter(([, retention]) => retention !== undefined && retention > 0)
    .map(([period, retention, keep, overridden]) => ({
      label: t('long-term-retention:row', {
        count: retention,
        period: t(`long-term-retention:${period}`),
        keep: backupRepository.getKeepLabel(period, keep),
      }),
      overridden,
    }))
)
</script>

<style lang="postcss" scoped>
.backup-job-review-target {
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
