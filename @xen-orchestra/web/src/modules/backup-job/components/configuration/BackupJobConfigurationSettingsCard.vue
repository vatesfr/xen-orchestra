<template>
  <UiCard>
    <UiTitle>{{ t('settings') }}</UiTitle>
    <VtsColumns :columns="3">
      <VtsColumn>
        <VtsTabularKeyValueList>
          <VtsTabularKeyValueRow :label="t('proxy')">
            <template #value>{{ proxy?.name }}</template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow v-if="isVmBackupJob" :label="t('snapshot-mode')">
            <template #value>
              <UiTag accent="info" variant="secondary">{{ snapshotModeTranslation }}</UiTag>
            </template>
          </VtsTabularKeyValueRow>
          <template v-if="hasTransferSettings">
            <VtsTabularKeyValueRow :label="t('vm-backup-failure-number-of-retries')">
              <template #value>{{ settings.nRetriesVmBackupFailures }}</template>
            </VtsTabularKeyValueRow>
            <VtsTabularKeyValueRow :label="t('timeout')">
              <template #value>{{ formattedTimeout }}</template>
            </VtsTabularKeyValueRow>
          </template>
        </VtsTabularKeyValueList>
      </VtsColumn>
      <VtsColumn>
        <VtsTabularKeyValueList>
          <VtsTabularKeyValueRow v-if="hasTransferSettings" :label="t('speed-limit')">
            <template #value>{{ formattedMaxExportRate }}</template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('report-when')">
            <template #value>{{ reportWhenValueTranslation }}</template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('report-recipients')">
            <template #value>
              <div v-if="reportRecipients.length > 0" class="values">
                <span v-for="reportRecipient in reportRecipients" :key="reportRecipient">{{ reportRecipient }}</span>
              </div>
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow v-if="hasTransferSettings" :label="t('concurrency')">
            <template #value>{{ settings.concurrency }}</template>
          </VtsTabularKeyValueRow>
        </VtsTabularKeyValueList>
      </VtsColumn>
      <VtsColumn>
        <VtsTabularKeyValueList>
          <VtsTabularKeyValueRow v-if="canSetCompression" :label="t('compression')">
            <template #value>
              <template v-if="compression !== undefined">{{ compression }}</template>
              <VtsStatus v-else :status="false" />
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow v-if="canSetOfflineBackup" :label="t('offline-backup')">
            <template #value>
              <VtsStatus :status="!!settings.offlineBackup" />
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('shorter-backup-reports')">
            <template #value>
              <VtsStatus :status="settings.backupReportTpl === 'compactMjml'" />
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow v-if="hasTransferSettings" :label="t('merge-backups-synchronously')">
            <template #value>
              <VtsStatus :status="!!settings.mergeBackupsSynchronously" />
            </template>
          </VtsTabularKeyValueRow>
        </VtsTabularKeyValueList>
      </VtsColumn>
    </VtsColumns>
  </UiCard>
</template>

<script setup lang="ts">
import { useXoBackupJobSettings } from '@/modules/backup-job/composables/use-xo-backup-job-settings.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import VtsColumns from '@core/components/columns/VtsColumns.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{ backupJob: FrontAnyXoBackupJob }>()

const { t } = useI18n()

const {
  compression,
  formattedTimeout,
  formattedMaxExportRate,
  proxy,
  reportWhenValueTranslation,
  settings,
  snapshotModeTranslation,
  isVmBackupJob,
  hasTransferSettings,
  canSetCompression,
  canSetOfflineBackup,
} = useXoBackupJobSettings(() => backupJob)

const reportRecipients = computed(() => settings.reportRecipients ?? [])
</script>

<style scoped lang="postcss">
.values {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
