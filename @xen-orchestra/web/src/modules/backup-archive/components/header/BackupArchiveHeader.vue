<template>
  <BackupArchiveHeaderBreadcrumb :backup-archive :archive-name />
  <UiHeadBar icon="object:backup-archive">
    {{ archiveName }}
  </UiHeadBar>
  <TabList>
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/admin/backup-archive/[id]/general', params: { id: backupArchive.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('general') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink
      v-if="backupArchive.type === 'xo-vm-backup'"
      v-slot="{ isActive, href }"
      :to="{ name: '/admin/backup-archive/[id]/vdis', params: { id: backupArchive.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('vdis') }}
      </UiTabItem>
    </RouterLink>
  </TabList>
</template>

<script setup lang="ts">
import BackupArchiveHeaderBreadcrumb from '@/modules/backup-archive/components/header/BackupArchiveHeaderBreadcrumb.vue'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import TabList from '@core/components/tab-list/TabList.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{ backupArchive: FrontXoBackupArchive }>()

const { t } = useI18n()

const archiveName = computed(() => {
  switch (backupArchive.type) {
    case 'xo-vm-backup':
      return backupArchive.vm.name_label
    case 'xo-pool-metadata-backup':
      return backupArchive.pool.name_label
    default:
      return backupArchive.jobName ?? backupArchive.jobId
  }
})
</script>
