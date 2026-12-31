<template>
  <VtsSidePanel :has-selection="!!disk" @close="emit('close')">
    <template v-if="disk">
      <BackupArchiveVdiSnapshotInfosCard :disk />
    </template>
  </VtsSidePanel>
</template>

<script lang="ts" setup>
import BackupArchiveVdiSnapshotInfosCard from '@/modules/backup-archive/components/vdi-snapshots/panel/cards/BackupArchiveVdiSnapshotInfosCard.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'

defineProps<{
  disk?: FrontXoVmBackupArchive['disks'][number]
}>()

const emit = defineEmits<{
  close: []
}>()
</script>
