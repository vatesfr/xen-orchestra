<template>
  <VtsSidePanel :has-selection="!!backupArchive" @close="emit('close')">
    <template v-if="backupArchive" #actions>
      <VmBackupArchiveRestoreButton :backup-archive />
      <BackupArchiveHealthCheckButton :backup-archive />
    </template>

    <template v-if="backupArchive" #more-actions>
      <BackupArchiveDeleteButton :backup-archive />
    </template>

    <template v-if="backupArchive" #default>
      <VmBackupArchiveInfosCard :backup-archive />
      <VmBackupArchiveVdisCard v-if="backupArchive.disks.length > 0" :backup-archive />
    </template>
  </VtsSidePanel>
</template>

<script lang="ts" setup>
import BackupArchiveDeleteButton from '@/modules/backup-archive/components/actions/delete/BackupArchiveDeleteButton.vue'
import BackupArchiveHealthCheckButton from '@/modules/backup-archive/components/actions/health-check/BackupArchiveHealthCheckButton.vue'
import VmBackupArchiveRestoreButton from '@/modules/backup-archive/components/actions/restore/VmBackupArchiveRestoreButton.vue'
import VmBackupArchiveInfosCard from '@/modules/backup-archive/components/list/panel/cards/VmBackupArchiveInfosCard.vue'
import VmBackupArchiveVdisCard from '@/modules/backup-archive/components/list/panel/cards/VmBackupArchiveVdisCard.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'

const { backupArchive } = defineProps<{
  backupArchive?: FrontXoVmBackupArchive
}>()

const emit = defineEmits<{
  close: []
}>()
</script>
