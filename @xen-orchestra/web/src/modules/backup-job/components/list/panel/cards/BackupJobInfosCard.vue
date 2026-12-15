<template>
  <UiPanelCard>
    <UiPanelCardTitle
      :id="backupJob.id"
      size="medium"
      :label="backupJob.name ?? t('untitled')"
      :to="logsRoute"
      icon="object:backup-job"
    />
    <VtsCardRowList>
      <VtsCardRowKeyValue :values="typeLabels">
        <template #key>{{ t('type') }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('mode') }}</template>
        <template #value>{{ modeLabel }}</template>
        <template v-if="modeLabel" #addons>
          <VtsCopyButton :value="modeLabel" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('status') }}</template>
        <template #value>
          <VtsStatus :status="isEnabled" />
        </template>
      </VtsCardRowKeyValue>
      <template v-if="healthCheckStatus !== undefined">
        <VtsCardRowKeyValue>
          <template #key>{{ t('health-check') }}</template>
          <template #value>
            <VtsStatus :status="healthCheckStatus" />
          </template>
        </VtsCardRowKeyValue>
        <template v-if="healthCheckSrs.length > 0">
          <VtsCardRowKeyValue v-for="({ id, sr, icon }, index) in healthCheckSrs" :key="id">
            <template #key>
              <template v-if="index === 0">{{ t('health-check-sr') }}</template>
            </template>
            <template #value>
              <UiLink
                v-if="sr !== undefined"
                size="small"
                :icon
                :to="{ name: '/sr/[id]/general', params: { id: sr.id } }"
              >
                {{ sr.name_label }}
              </UiLink>
              <template v-else>{{ id }}</template>
            </template>
            <template #addons>
              <VtsCopyButton :value="sr?.name_label ?? id" />
            </template>
          </VtsCardRowKeyValue>
        </template>
        <VtsCardRowKeyValue v-else>
          <template #key>{{ t('health-check-sr') }}</template>
          <template #value />
        </VtsCardRowKeyValue>
        <VtsCardRowKeyValue align-top>
          <template #key>{{ t('health-check-tags') }}</template>
          <template #value>
            <UiTagsList v-if="healthCheckVmTags.length > 0">
              <VtsTag v-for="tag in healthCheckVmTags" :key="tag" :value="tag" />
            </UiTagsList>
            <template v-else-if="healthCheckStatus !== 'disabled'">{{ t('all-vms') }}</template>
          </template>
          <template v-if="healthCheckVmTags.length > 0" #addons>
            <VtsCopyButton :value="healthCheckVmTags.join(', ')" />
          </template>
        </VtsCardRowKeyValue>
      </template>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import { useXoBackupJobModeLabel } from '@/modules/backup-job/composables/use-xo-backup-job-mode-label.composable.ts'
import { useXoBackupJobTypeLabels } from '@/modules/backup-job/composables/use-xo-backup-job-type-labels.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import {
  getBackupJobHealthCheckSrIds,
  getBackupJobHealthCheckStatus,
  getBackupJobHealthCheckVmTags,
  isBackupJobEnabled,
} from '@/modules/backup-job/utils/xo-backup-job.util.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob, schedules } = defineProps<{
  backupJob: FrontAnyXoBackupJob
  schedules: FrontXoSchedule[]
}>()

const { t } = useI18n()

const { isAdmin } = useCurrentUserPrivileges()

const logsRoute = computed(() =>
  isAdmin.value ? { name: '/admin/backup-job/[id]/logs' as const, params: { id: backupJob.id } } : undefined
)

const { getSrById } = useXoSrCollection()

const { getSrStatusIcon } = useXoSrUtils()

const { getBackupJobTypeLabels } = useXoBackupJobTypeLabels()

const typeLabels = computed(() => getBackupJobTypeLabels(backupJob))

const { getBackupJobModeLabel } = useXoBackupJobModeLabel()

const modeLabel = computed(() => getBackupJobModeLabel(backupJob))

const isEnabled = computed(() => isBackupJobEnabled(schedules))

const healthCheckStatus = computed(() => getBackupJobHealthCheckStatus(backupJob))

const healthCheckSrs = computed(() =>
  getBackupJobHealthCheckSrIds(backupJob).map(id => {
    const sr = getSrById(id)

    return { id, sr, icon: sr !== undefined ? getSrStatusIcon(sr) : undefined }
  })
)

const healthCheckVmTags = computed(() => getBackupJobHealthCheckVmTags(backupJob))
</script>
