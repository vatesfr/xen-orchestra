<template>
  <VtsTabularKeyValueList class="backup-job-review-planning">
    <ReviewRow
      :label="t('resulting-expression')"
      :value="form.formData.cron"
      :overridden="overridden.cron"
    />
    <ReviewRow :label="t('timezone')" :value="form.formData.timezone" :overridden="overridden.timezone" />
    <VtsTabularKeyValueRow :label="t('next-runs')">
      <template #value>
        <div class="lines">
          <span v-for="run of nextRuns" :key="run.date.getTime()">{{ run.label }}</span>
        </div>
      </template>
    </VtsTabularKeyValueRow>
    <template v-if="!isMetadata">
      <ReviewRow :label="t('timeout')" :value="timeout" :overridden="overridden.timeout" />
      <ReviewRow
        :label="t('vm-backup-failure-number-of-retries')"
        :value="form.formData.nRetriesVmBackupFailures?.toString()"
        :overridden="overridden.nRetriesVmBackupFailures"
      />
    </template>
    <ReviewRow :label="t('report-when')" :value="reportWhenLabel" :overridden="overridden.reportWhen" />
    <ReviewRow :label="t('report-recipients')" :overridden="overridden.reportRecipients">
      <div class="lines">
        <span v-for="recipient of form.formData.reportRecipients" :key="recipient">{{ recipient }}</span>
      </div>
    </ReviewRow>
    <ReviewRow :label="t('hide-successful-items')" :overridden="overridden.hideSuccessfulItems">
      <VtsStatus :status="form.formData.hideSuccessfulItems" />
    </ReviewRow>
  </VtsTabularKeyValueList>
</template>

<script lang="ts" setup>
import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import type {
  BackupJobPlanningForm,
  BackupJobPlanningFormData,
} from '@/modules/backup-job/form/use-backup-job-planning-form.ts'
import { useScheduleNextRuns } from '@/modules/schedule/composables/use-schedule-next-runs.composable.ts'
import ReviewRow from '@/shared/components/review/ReviewRow.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import { formatTimeout } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form, saved } = defineProps<{
  form: BackupJobPlanningForm
  saved?: BackupJobPlanningFormData
  isMetadata: boolean
}>()

const { t, locale } = useI18n()

const { overridden } = useBackupJobReviewChanges(
  () => form.formData,
  () => saved
)

const timeout = computed(() =>
  formatTimeout(form.formData.timeout === undefined ? undefined : form.formData.timeout * 3600e3, locale.value)
)

const reportWhenLabel = computed(() => form.getReportWhenLabel(form.formData.reportWhen))

const nextRuns = useScheduleNextRuns(
  () => form.formData.cron,
  () => form.formData.timezone
)
</script>

<style lang="postcss" scoped>
.backup-job-review-planning {
  .lines {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
}
</style>
