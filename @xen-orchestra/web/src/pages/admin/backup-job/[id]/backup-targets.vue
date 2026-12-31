<template>
  <div class="backup-targets">
    <UiCard v-if="backupJob.type === 'backup'">
      <BackupJobBackupTargetsStorageRepositoriesTable
        :srs="storageRepositoryTargets"
        :busy="!areSrsReady"
        :error="hasSrFetchError"
      />
    </UiCard>
    <UiCard>
      <BackupJobBackupTargetsBackupRepositoriesTable
        :brs="backupRepositoryTargets"
        :busy="!areBackupRepositoriesReady"
        :error="hasBackupRepositoryFetchError"
      />
    </UiCard>
  </div>
</template>

<script setup lang="ts">
import BackupJobBackupTargetsBackupRepositoriesTable from '@/modules/backup-job/components/backup-targets/BackupJobBackupTargetsBackupRepositoriesTable.vue'
import BackupJobBackupTargetsStorageRepositoriesTable from '@/modules/backup-job/components/backup-targets/BackupJobBackupTargetsStorageRepositoriesTable.vue'
import { useXoBackupJobTargets } from '@/modules/backup-job/composables/use-xo-backup-job-targets.composable.ts'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import UiCard from '@core/components/ui/card/UiCard.vue'

const { backupJob } = defineProps<{ backupJob: FrontAnyXoBackupJob }>()

const { storageRepositoryTargets, backupRepositoryTargets } = useXoBackupJobTargets(() => backupJob)

const { areSrsReady, hasSrFetchError } = useXoSrCollection()

const { areBackupRepositoriesReady, hasBackupRepositoryFetchError } = useXoBackupRepositoryCollection()
</script>

<style scoped lang="postcss">
.backup-targets {
  --vts-table-sticky-top: -0.8rem;

  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  padding: 0.8rem;
}
</style>
