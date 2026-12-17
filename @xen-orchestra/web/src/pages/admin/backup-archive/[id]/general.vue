<template>
  <div class="scroll-container">
    <VtsColumns :columns="backupArchive.type === 'xo-config-backup' ? 1 : 2" extra-space-around>
      <VtsColumn>
        <BackupArchiveGeneralInfoCard :backup-archive />
      </VtsColumn>
      <VtsColumn v-if="backupArchive.type !== 'xo-config-backup'">
        <BackupArchiveGeneralPropertiesCard v-if="backupArchive.type === 'xo-vm-backup'" :backup-archive />
        <BackupArchiveGeneralPoolCard v-else-if="backupArchive.type === 'xo-pool-metadata-backup'" :backup-archive />
      </VtsColumn>
    </VtsColumns>
  </div>
</template>

<script setup lang="ts">
import BackupArchiveGeneralInfoCard from '@/modules/backup-archive/components/general/BackupArchiveGeneralInfoCard.vue'
import BackupArchiveGeneralPoolCard from '@/modules/backup-archive/components/general/BackupArchiveGeneralPoolCard.vue'
import BackupArchiveGeneralPropertiesCard from '@/modules/backup-archive/components/general/BackupArchiveGeneralPropertiesCard.vue'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import VtsColumns from '@core/components/columns/VtsColumns.vue'

defineProps<{ backupArchive: FrontXoBackupArchive }>()
</script>

<style lang="postcss" scoped>
.scroll-container {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
</style>
