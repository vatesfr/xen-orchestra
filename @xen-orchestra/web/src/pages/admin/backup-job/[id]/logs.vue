<template>
  <VtsContentSidePanel>
    <div class="container">
      <UiCard>
        <BackupJobLogsTable :backup-job />
      </UiCard>
    </div>

    <template #panel>
      <BackupLogSidePanel :backup-log="selectedBackupLog" @close="selectedBackupLog = undefined" />
    </template>
  </VtsContentSidePanel>
</template>

<script setup lang="ts">
import BackupJobLogsTable from '@/modules/backup-job/components/logs/BackupJobLogsTable.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import BackupLogSidePanel from '@/modules/backup-log/components/list/panel/BackupLogSidePanel.vue'
import {
  type FrontXoBackupLog,
  useXoBackupLogCollection,
} from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'

defineProps<{ backupJob: FrontAnyXoBackupJob }>()

const { getBackupLogById } = useXoBackupLogCollection()

const selectedBackupLog = useRouteQuery<FrontXoBackupLog | undefined>('id', {
  toData: id => getBackupLogById(id as FrontXoBackupLog['id']),
  toQuery: backupLog => backupLog?.id ?? '',
})
</script>

<style scoped lang="postcss">
.container {
  height: fit-content;
  margin: 0.8rem;
}
</style>
