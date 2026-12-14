<template>
  <BackupArchiveHeaderBreadcrumb :backup-archive :archive-name />
  <UiHeadBar icon="object:backup-archive-item">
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
        {{ t('vdi-snapshots') }}
      </UiTabItem>
    </RouterLink>
  </TabList>
</template>

<script setup lang="ts">
import BackupArchiveHeaderBreadcrumb from '@/modules/backup-archive/components/header/BackupArchiveHeaderBreadcrumb.vue'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import TabList from '@core/components/tab-list/TabList.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{ backupArchive: FrontXoBackupArchive }>()

const { t } = useI18n()

const { getVmById } = useXoVmCollection()

const { getPoolById } = useXoPoolCollection()

const objectName = computed(() => {
  switch (backupArchive.type) {
    case 'xo-vm-backup':
      return getVmById(backupArchive.vm.uuid as FrontXoVm['id'])?.name_label ?? backupArchive.vm.name_label
    case 'xo-pool-metadata-backup':
      return getPoolById(backupArchive.pool.uuid as FrontXoPool['id'])?.name_label ?? backupArchive.pool.name_label
    default:
      return t('backup:xo-config')
  }
})

const archiveName = computed(() => `${objectName.value} ${formatDateTime(backupArchive.timestamp)}`)
</script>
