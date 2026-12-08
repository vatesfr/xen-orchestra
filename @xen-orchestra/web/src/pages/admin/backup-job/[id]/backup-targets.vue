<template>
  <div class="backup-targets">
    <UiCard v-if="backupJob.type === 'backup'">
      <BackupJobStorageRepositoryTargetsTable
        :srs="storageRepositoryTargets"
        :busy="!areSrsReady"
        :error="hasSrFetchError"
      />
    </UiCard>
    <UiCard>
      <BackupJobBackupRepositoryTargetsTable
        :brs="backupRepositoryTargets"
        :busy="!areBackupRepositoriesReady"
        :error="hasBackupRepositoryFetchError"
      />
    </UiCard>
  </div>
</template>

<script setup lang="ts">
import BackupJobBackupRepositoryTargetsTable from '@/modules/backup-job/components/backup-targets/BackupJobBackupRepositoryTargetsTable.vue'
import BackupJobStorageRepositoryTargetsTable from '@/modules/backup-job/components/backup-targets/BackupJobStorageRepositoryTargetsTable.vue'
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
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  padding: 0.8rem;
}
</style>
