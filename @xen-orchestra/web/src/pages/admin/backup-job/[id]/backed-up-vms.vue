<template>
  <div v-if="backupJob.type === 'backup'" class="backed-up-vms">
    <BackupJobBackedUpVmsConfigurationCard :backup-job />
    <UiCard>
      <BackupJobBackedUpVmsTable :backup-job :busy="!areVmsReady" :error="hasVmFetchError" />
    </UiCard>
  </div>
</template>

<script setup lang="ts">
import BackupJobBackedUpVmsConfigurationCard from '@/modules/backup-job/components/backed-up-vms/BackupJobBackedUpVmsConfigurationCard.vue'
import BackupJobBackedUpVmsTable from '@/modules/backup-job/components/backed-up-vms/BackupJobBackedUpVmsTable.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import UiCard from '@core/components/ui/card/UiCard.vue'

defineProps<{ backupJob: FrontAnyXoBackupJob }>()

const { areVmsReady, hasVmFetchError } = useXoVmCollection()
</script>

<style scoped lang="postcss">
.backed-up-vms {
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
