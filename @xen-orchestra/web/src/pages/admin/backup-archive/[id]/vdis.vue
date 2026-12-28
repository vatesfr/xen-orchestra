<template>
  <VtsContentSidePanel>
    <UiCard class="container">
      <BackupArchiveVdiSnapshotsTable :disks :is-full-backup />
    </UiCard>
    <template #panel>
      <BackupArchiveVdiSnapshotSidePanel :disk="selectedDisk" @close="selectedDisk = undefined" />
    </template>
  </VtsContentSidePanel>
</template>

<script setup lang="ts">
import BackupArchiveVdiSnapshotsTable from '@/modules/backup-archive/components/vdi-snapshots/BackupArchiveVdiSnapshotsTable.vue'
import BackupArchiveVdiSnapshotSidePanel from '@/modules/backup-archive/components/vdi-snapshots/panel/BackupArchiveVdiSnapshotSidePanel.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { computed } from 'vue'

type BackupArchiveDisk = FrontXoVmBackupArchive['disks'][number]

const { backupArchive } = defineProps<{ backupArchive: FrontXoBackupArchive }>()

const disks = computed(() => (backupArchive.type === 'xo-vm-backup' ? backupArchive.disks : []))

const isFullBackup = computed(() => backupArchive.type === 'xo-vm-backup' && backupArchive.mode === 'full')

const selectedDisk = useRouteQuery<BackupArchiveDisk | undefined>('id', {
  toData: id => disks.value.find(disk => disk.id === id),
  toQuery: disk => disk?.id ?? '',
})
</script>

<style lang="postcss" scoped>
.container {
  height: fit-content;
  margin: 0.8rem;
}
</style>
