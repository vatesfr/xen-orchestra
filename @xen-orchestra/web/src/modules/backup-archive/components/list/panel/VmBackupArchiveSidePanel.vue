<template>
  <VtsSidePanel :has-selection="!!backupArchive" @close="emit('close')">
    <template v-if="backupArchive" #actions>
      <BackupArchiveHealthCheckButton :backup-archive />
      <VtsActionsMenu :label="t('more-actions')" size="medium">
        <BackupArchiveDeleteButton :backup-archive />
      </VtsActionsMenu>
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
import VmBackupArchiveInfosCard from '@/modules/backup-archive/components/list/panel/cards/VmBackupArchiveInfosCard.vue'
import VmBackupArchiveVdisCard from '@/modules/backup-archive/components/list/panel/cards/VmBackupArchiveVdisCard.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import VtsSidePanel from '@core/components/panel/VtsSidePanel.vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive?: FrontXoVmBackupArchive
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()
</script>
