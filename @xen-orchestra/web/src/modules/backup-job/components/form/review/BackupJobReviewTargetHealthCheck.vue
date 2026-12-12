<template>
  <div class="backup-job-review-target-health-check">
    <UiSubtitle>{{ t('health-check') }}</UiSubtitle>
    <VtsTabularKeyValueList>
      <ReviewRow :label="t('enable-health-check')" :overridden="overridden.healthCheckEnabled">
        <VtsStatus :status="form.formData.healthCheckEnabled" />
      </ReviewRow>
      <template v-if="form.formData.healthCheckEnabled">
        <ReviewRow
          :label="t('health-check-sr')"
          :value="srName"
          :overridden="wasEnabled && overridden.healthCheckSr"
        />
        <ReviewRow :label="t('timeout')" :value="timeout" :overridden="wasEnabled && overridden.healthCheckTimeout" />
        <ReviewRow
          :label="t('health-check-vm-tags')"
          :value="vmTagsLabel"
          :overridden="wasEnabled && overridden.healthCheckVmTags"
        />
        <ReviewRow
          :label="t('health-check-frequency')"
          :value="scheduleLabel"
          :overridden="wasEnabled && overridden.healthCheckSchedule"
        />
        <BackupJobReviewCalendarRows
          v-if="form.formData.healthCheckSchedule === 'dynamic'"
          :month-days="form.bindings.healthCheckMonthDays"
          :week-days="form.bindings.healthCheckWeekDays"
          :hours="form.bindings.healthCheckHours"
          :month-days-overridden="wasScheduleDynamic && overridden.healthCheckMonthDays"
          :week-days-overridden="wasScheduleDynamic && overridden.healthCheckWeekDays"
          :hours-overridden="wasScheduleDynamic && overridden.healthCheckHours"
        />
      </template>
    </VtsTabularKeyValueList>
  </div>
</template>

<script lang="ts" setup>
import BackupJobReviewCalendarRows from '@/modules/backup-job/components/form/review/BackupJobReviewCalendarRows.vue'
import { useBackupJobReviewChanges } from '@/modules/backup-job/composables/use-backup-job-review-changes.composable.ts'
import type {
  BackupJobTargetHealthCheckForm,
  BackupJobTargetHealthCheckFormData,
} from '@/modules/backup-job/form/target/use-backup-job-target-health-check-form.ts'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import ReviewRow from '@/shared/components/review/ReviewRow.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import UiSubtitle from '@core/components/ui/subtitle/UiSubtitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form, saved } = defineProps<{
  form: BackupJobTargetHealthCheckForm
  saved?: BackupJobTargetHealthCheckFormData
}>()

const { t } = useI18n()

const { overridden } = useBackupJobReviewChanges(
  () => form.formData,
  () => saved
)

const wasEnabled = computed(() => saved?.healthCheckEnabled === true)

const wasScheduleDynamic = computed(() => wasEnabled.value && saved?.healthCheckSchedule === 'dynamic')

const { getSrById } = useXoSrCollection()

const srName = computed(() =>
  form.formData.healthCheckSr === undefined ? undefined : getSrById(form.formData.healthCheckSr)?.name_label
)

const timeout = computed(() =>
  form.formData.healthCheckTimeout === undefined
    ? undefined
    : `${form.formData.healthCheckTimeout} ${t('cron:unit:minute')}`
)

const vmTagsLabel = computed(() =>
  form.formData.healthCheckVmTags.length === 0 ? t('all-vms') : form.formData.healthCheckVmTags.join(', ')
)

const scheduleLabel = computed(() => form.getScheduleLabel(form.formData.healthCheckSchedule))
</script>

<style lang="postcss" scoped>
.backup-job-review-target-health-check {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
