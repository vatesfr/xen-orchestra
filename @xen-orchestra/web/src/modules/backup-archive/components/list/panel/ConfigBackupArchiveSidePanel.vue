<template>
  <VtsSidePanel :has-selection="!!backupArchive" @close="emit('close')">
    <template v-if="backupArchive">
      <ConfigBackupArchiveInfosCard :backup-archive />
    </template>
  </VtsSidePanel>
</template>

<script lang="ts" setup>
import ConfigBackupArchiveInfosCard from '@/modules/backup-archive/components/list/panel/cards/ConfigBackupArchiveInfosCard.vue'
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'

const { backupArchive } = defineProps<{
  backupArchive?: FrontXoConfigBackupArchive
}>()

const emit = defineEmits<{
  close: []
}>()
</script>
