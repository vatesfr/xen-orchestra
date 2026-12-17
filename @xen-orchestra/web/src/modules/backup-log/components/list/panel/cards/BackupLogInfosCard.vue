<template>
  <UiPanelCard>
    <UiPanelCardTitle
      :id="backupLog.id"
      size="medium"
      :label="logName"
      :to="{ name: '/admin/backup-log/[id]/general', params: { id: backupLog.id } }"
      icon="object:backup-run"
    />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('start-date') }}</template>
        <template #value>{{ formattedStartDate }}</template>
        <template #addons>
          <VtsCopyButton :value="formattedStartDate" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('end-date') }}</template>
        <template #value>{{ formattedEndDate }}</template>
        <template v-if="formattedEndDate !== undefined" #addons>
          <VtsCopyButton :value="formattedEndDate" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('duration') }}</template>
        <template #value>{{ duration }}</template>
        <template v-if="duration !== undefined" #addons>
          <VtsCopyButton :value="duration" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('status') }}</template>
        <template #value>
          <VtsStatus :status="backupLog.status" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('job') }}</template>
        <template #value>
          <UiLink
            v-if="job !== undefined"
            size="small"
            icon="object:backup-job"
            :to="{ name: '/admin/backup-job/[id]/logs', params: { id: job.id } }"
          >
            {{ job.name ?? t('untitled') }}
          </UiLink>
        </template>
        <template v-if="job?.name" #addons>
          <VtsCopyButton :value="job.name" />
        </template>
      </VtsCardRowKeyValue>
      <template v-if="srs.length > 0">
        <VtsCardRowKeyValue v-for="({ id, sr, icon }, index) in srs" :key="id">
          <template #key>
            <template v-if="index === 0">{{ t('sr') }}</template>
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
        <template #key>{{ t('sr') }}</template>
        <template #value />
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('task') }}</template>
        <template v-if="taskRoute !== undefined" #value>
          <UiLink size="small" icon="fa:bars-progress" :to="taskRoute">
            {{ taskLabel }}
          </UiLink>
        </template>
        <template v-if="taskLabel !== undefined" #addons>
          <VtsCopyButton :value="taskLabel" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupLogsUtils } from '@/modules/backup-log/composables/use-xo-backup-log-utils.composable.ts'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import { getBackupLogSrIds } from '@/modules/backup-log/utils/xo-backup-log.util.ts'
import { useXoSrUtils } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { useXoTaskCollection } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { getTaskRoute } from '@/modules/task/utils/xo-task.util.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupLog } = defineProps<{
  backupLog: FrontXoBackupLog
}>()

const { t } = useI18n()

const { useGetBackupJobById } = useXoBackupJobCollection()

const { getSrById } = useXoSrCollection()

const { tasks } = useXoTaskCollection()

const { getSrStatusIcon } = useXoSrUtils()

const { getBackupLogDate, getBackupLogDuration } = useXoBackupLogsUtils()

const formattedStartDate = computed(() => getBackupLogDate(backupLog.start))

const formattedEndDate = computed(() => getBackupLogDate(backupLog.end))

const logName = computed(() => t('log-name', { date: formattedStartDate.value }))

const duration = computed(() => getBackupLogDuration(backupLog.start, backupLog.end))

const job = useGetBackupJobById(() => backupLog.jobId)

const srs = computed(() =>
  getBackupLogSrIds(backupLog).map(id => {
    const sr = getSrById(id)

    return { id, sr, icon: sr !== undefined ? getSrStatusIcon(sr) : undefined }
  })
)

const task = computed(() => tasks.value.find(task => task.properties.runJobId === backupLog.id))

const taskRoute = computed(() => (task.value !== undefined ? getTaskRoute(task.value.id) : undefined))

const taskLabel = computed(() => (task.value !== undefined ? (task.value.properties.name ?? task.value.id) : undefined))
</script>
