<template>
  <UiCard>
    <UiTitle>{{ t('general-information') }}</UiTitle>
    <VtsColumns>
      <VtsColumn>
        <VtsTabularKeyValueList>
          <VtsTabularKeyValueRow :label="t('name')">
            <template #value>{{ backupJob.name ?? t('untitled') }}</template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('id')">
            <template #value>
              <VtsCodeSnippet :content="backupJob.id" copy />
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('status')">
            <template #value>
              <VtsStatus :status="isEnabled" />
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow v-if="healthCheckStatus !== undefined" :label="t('health-check')">
            <template #value>
              <VtsStatus :status="healthCheckStatus" />
            </template>
          </VtsTabularKeyValueRow>
        </VtsTabularKeyValueList>
      </VtsColumn>
      <VtsColumn>
        <VtsTabularKeyValueList>
          <VtsTabularKeyValueRow :label="t('type')">
            <template #value>
              <div v-if="typeLabels.length > 0" class="values">
                <span v-for="typeLabel in typeLabels" :key="typeLabel">{{ typeLabel }}</span>
              </div>
            </template>
          </VtsTabularKeyValueRow>
          <VtsTabularKeyValueRow :label="t('mode')">
            <template #value>{{ modeLabel }}</template>
          </VtsTabularKeyValueRow>
        </VtsTabularKeyValueList>
      </VtsColumn>
    </VtsColumns>
  </UiCard>
</template>

<script setup lang="ts">
import { useXoBackupJobModeLabel } from '@/modules/backup-job/composables/use-xo-backup-job-mode-label.composable.ts'
import { useXoBackupJobTypeLabels } from '@/modules/backup-job/composables/use-xo-backup-job-type-labels.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { getBackupJobHealthCheckStatus, isBackupJobEnabled } from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import { useXoScheduleCollection } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import VtsCodeSnippet from '@core/components/code-snippet/VtsCodeSnippet.vue'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import VtsColumns from '@core/components/columns/VtsColumns.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{ backupJob: FrontAnyXoBackupJob }>()

const { t } = useI18n()

const typeLabels = useXoBackupJobTypeLabels(() => backupJob)

const modeLabel = useXoBackupJobModeLabel(() => backupJob)

const { schedulesByJobId } = useXoScheduleCollection()

const isEnabled = computed(() => isBackupJobEnabled(schedulesByJobId.value.get(backupJob.id) ?? []))

const healthCheckStatus = computed(() => getBackupJobHealthCheckStatus(backupJob))
</script>

<style scoped lang="postcss">
.values {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}
</style>
