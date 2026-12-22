<template>
  <VtsSidePanel :has-selection="!!backupArchive" @close="emit('close')">
    <template v-if="backupArchive" #actions>
      <PoolBackupArchiveRestoreButton :backup-archive />
      <BackupArchiveDeleteButton :backup-archive />
    </template>

    <template v-if="backupArchive" #default>
      <PoolBackupArchiveInfosCard :backup-archive />
      <PoolBackupArchivePoolCard :backup-archive />
    </template>
  </VtsSidePanel>
</template>

<script lang="ts" setup>
import BackupArchiveDeleteButton from '@/modules/backup-archive/components/actions/delete/BackupArchiveDeleteButton.vue'
import PoolBackupArchiveRestoreButton from '@/modules/backup-archive/components/actions/restore/PoolBackupArchiveRestoreButton.vue'
import PoolBackupArchiveInfosCard from '@/modules/backup-archive/components/list/panel/cards/PoolBackupArchiveInfosCard.vue'
import PoolBackupArchivePoolCard from '@/modules/backup-archive/components/list/panel/cards/PoolBackupArchivePoolCard.vue'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'

const { backupArchive } = defineProps<{
  backupArchive?: FrontXoPoolBackupArchive
}>()

const emit = defineEmits<{
  close: []
}>()
</script>
