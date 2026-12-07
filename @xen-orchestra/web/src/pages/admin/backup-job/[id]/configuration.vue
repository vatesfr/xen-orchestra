<template>
  <div class="configuration">
    <BackupJobConfigurationGeneralInfoCard :backup-job />
    <BackupJobConfigurationSettingsCard :backup-job />
    <UiCard>
      <BackupJobSchedulesTable :backup-job />
    </UiCard>
  </div>
</template>

<script setup lang="ts">
import BackupJobConfigurationGeneralInfoCard from '@/modules/backup-job/components/configuration/BackupJobConfigurationGeneralInfoCard.vue'
import BackupJobConfigurationSettingsCard from '@/modules/backup-job/components/configuration/BackupJobConfigurationSettingsCard.vue'
import BackupJobSchedulesTable from '@/modules/backup-job/components/configuration/BackupJobSchedulesTable.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import UiCard from '@core/components/ui/card/UiCard.vue'

defineProps<{ backupJob: FrontAnyXoBackupJob }>()
</script>

<style scoped lang="postcss">
.configuration {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  padding: 0.8rem;
}
</style>
