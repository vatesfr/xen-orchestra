<template>
  <div class="backup-archive-header-breadcrumb">
    <UiBreadcrumb :size>
      <UiLink :size :to="{ name: '/admin/backup-and-replication/jobs' }" icon="object:backup-archive">
        {{ t('backup-and-replication') }}
      </UiLink>
      <UiLink :size :to="archivesRoute">
        {{ t('archives') }}
      </UiLink>
      <span class="archive-name">
        <VtsIcon name="object:backup-archive-item" size="current" />
        {{ archiveName }}
      </span>
    </UiBreadcrumb>
  </div>
</template>

<script setup lang="ts">
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiBreadcrumb from '@core/components/ui/breadcrumb/UiBreadcrumb.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoBackupArchive
  archiveName: string
}>()

const { t } = useI18n()

const uiStore = useUiStore()

const size = computed(() => (uiStore.isSmall ? 'small' : 'medium'))

const archivesRoute = computed(() => {
  switch (backupArchive.type) {
    case 'xo-vm-backup':
      return { name: '/admin/backup-and-replication/archives/vms' } as const
    case 'xo-pool-metadata-backup':
      return { name: '/admin/backup-and-replication/archives/pool-metadata' } as const
    default:
      return { name: '/admin/backup-and-replication/archives/xo-config' } as const
  }
})
</script>

<style lang="postcss" scoped>
.backup-archive-header-breadcrumb {
  min-height: 5.6rem;
  padding: 1.2rem 1.6rem;
  display: flex;
  gap: 1.6rem;
  align-items: center;
  border-block-end: 0.1rem solid var(--color-neutral-border);
  background-color: var(--color-neutral-background-primary);
  justify-content: space-between;
  overflow-y: auto;

  .archive-name {
    display: flex;
    align-items: center;
    gap: 1rem;
  }
}
</style>
