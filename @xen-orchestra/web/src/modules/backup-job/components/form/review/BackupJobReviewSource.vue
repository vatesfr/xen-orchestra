<template>
  <div class="backup-job-review-source">
    <VtsTabularKeyValueList>
      <ReviewRow :label="t('name')" :value="form.formData.name" :overridden="overridden.name" />
      <ReviewRow :label="t('enabled')" :overridden="overridden.enabled">
        <VtsStatus :status="form.formData.enabled" />
      </ReviewRow>
      <ReviewRow :label="t('data-source')" :value="dataSourceLabel" />
      <ReviewRow v-if="!form.isMetadata.value" :label="t('backup-mode')" :value="modeLabel" />
      <template v-if="form.isMirror.value">
        <ReviewRow :label="t('source-proxy')" :value="sourceProxy?.name" />
        <ReviewRow
          :label="t('source-backup-repository')"
          :value="sourceBackupRepository?.name"
          :overridden="overridden.sourceBackupRepository"
        />
      </template>
      <template v-if="form.isMetadata.value">
        <ReviewRow :label="t('save-xo-config')" :overridden="overridden.saveXoConfig">
          <VtsStatus :status="form.formData.saveXoConfig" />
        </ReviewRow>
        <ReviewRow :label="t('save-pools-metadata')" :overridden="overridden.savePoolsMetadata">
          <VtsStatus :status="form.formData.savePoolsMetadata" />
        </ReviewRow>
      </template>
      <ReviewRow
        v-if="!form.isMetadata.value || form.formData.savePoolsMetadata"
        :label="t('scope-type')"
        :value="scopeTypeLabel"
        :overridden="hadScope && overridden.scopeType"
      />
      <ReviewRow v-if="isManualVmSelection" :label="t('scope-preview')">
        <BackupJobReviewScopePreview
          :items="selectedVmItems"
          :count-label="t('n-vms', { n: selectedVmItems.length })"
          :added-ids="vmChanges?.addedIds"
          :deleted-label="deletedVmsLabel"
        />
      </ReviewRow>
      <ReviewRow v-if="isManualPoolSelection" :label="t('scope-preview')">
        <BackupJobReviewScopePreview
          :items="selectedPoolItems"
          :count-label="t('n-pools', { n: selectedPoolItems.length })"
          :added-ids="poolChanges?.addedIds"
          :deleted-label="deletedPoolsLabel"
        />
      </ReviewRow>
    </VtsTabularKeyValueList>
    <VtsQueryBuilderPreview
      v-if="isDynamicPoolSelection"
      :filter="form.formData.poolFilter"
      :schema="poolSchema"
      :items="matchedPoolItems"
      :count-label="t('n-pools', { n: matchedPoolItems.length })"
      :overridden="wasDynamicSelection && overridden.poolFilter"
    />
    <BackupJobFormSmartModeCriteria
      v-if="smartModeCriteria !== undefined"
      :vms="smartModeCriteria"
      :items="matchedSelectionItems"
    />
    <VtsQueryBuilderPreview
      v-else-if="isDynamicVmSelection"
      :filter="form.formData.vmFilter"
      :schema="vmSelectionSchema"
      :items="matchedSelectionItems"
      :count-label="t('n-vms', { n: matchedSelectionItems.length })"
      :overridden="wasDynamicSelection && overridden.vmFilter"
    >
      <template #items>
        <BackupJobFormScopePreviewList :items="matchedSelectionItems" />
      </template>
    </VtsQueryBuilderPreview>
  </div>
</template>

<script lang="ts" setup>
import BackupJobFormScopePreviewList from '@/modules/backup-job/components/form/BackupJobFormScopePreviewList.vue'
import BackupJobFormSmartModeCriteria from '@/modules/backup-job/components/form/BackupJobFormSmartModeCriteria.vue'
import BackupJobReviewScopePreview from '@/modules/backup-job/components/form/review/BackupJobReviewScopePreview.vue'
import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import type {
  BackupJobSourceForm,
  BackupJobSourceFormData,
} from '@/modules/backup-job/form/use-backup-job-source-form.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { useXoProxyCollection } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import ReviewRow from '@/shared/components/review/ReviewRow.vue'
import VtsQueryBuilderPreview from '@core/components/query-builder/VtsQueryBuilderPreview.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form, saved } = defineProps<{
  form: BackupJobSourceForm
  saved?: BackupJobSourceFormData
}>()

const { t } = useI18n()

const { overridden, getSelectionChanges } = useBackupJobReviewChanges(
  () => form.formData,
  () => saved
)

const { useGetProxyById } = useXoProxyCollection()

const { useGetBackupRepositoryById } = useXoBackupRepositoryCollection()

const dataSourceLabel = computed(() => form.getDataSourceLabel(form.formData.dataSource))

const modeLabel = computed(() => form.getModeLabel(form.formData.mode))

const scopeTypeLabel = computed(() => form.getScopeTypeLabel(form.formData.scopeType))

const sourceProxy = useGetProxyById(() => form.formData.proxy)

const sourceBackupRepository = useGetBackupRepositoryById(() => form.formData.sourceBackupRepository)

const isManualVmSelection = computed(() => form.hasVmSelection.value && form.formData.scopeType === 'manual')

const isDynamicVmSelection = computed(() => form.hasVmSelection.value && form.formData.scopeType === 'smart')

const isManualPoolSelection = computed(() => form.hasPoolSelection.value && form.formData.scopeType === 'manual')

const hadScope = computed(() => !form.isMetadata.value || saved?.savePoolsMetadata === true)

const wasDynamicSelection = computed(() => hadScope.value && saved?.scopeType === 'smart')

const vmChanges = computed(() => getSelectionChanges('scopeType', 'vmIds'))

const poolChanges = computed(() => (hadScope.value ? getSelectionChanges('scopeType', 'poolIds') : undefined))

const deletedVmsLabel = computed(() =>
  vmChanges.value?.deletedCount ? t('n-vms-deleted', { n: vmChanges.value.deletedCount }) : undefined
)

const deletedPoolsLabel = computed(() =>
  poolChanges.value?.deletedCount ? t('n-pools-deleted', { n: poolChanges.value.deletedCount }) : undefined
)

const isDynamicPoolSelection = computed(() => form.hasPoolSelection.value && form.formData.scopeType === 'smart')

const {
  smartModeCriteria,
  vmSelectionSchema,
  matchedSelectionItems,
  selectedSelectionItems: selectedVmItems,
  poolSchema,
  matchedPoolItems,
  selectedPoolItems,
} = form
</script>

<style lang="postcss" scoped>
.backup-job-review-source {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
