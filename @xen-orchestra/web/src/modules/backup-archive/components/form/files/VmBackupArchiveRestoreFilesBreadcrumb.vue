<template>
  <component :is="renderBreadcrumb" />
</template>

<script lang="ts" setup>
import VmBackupArchiveRestoreFilesBreadcrumbItem from '@/modules/backup-archive/components/form/files/VmBackupArchiveRestoreFilesBreadcrumbItem.vue'
import type {
  VmBackupArchiveRestoreFilesCrumb,
  VmBackupArchiveRestoreFilesFolder,
} from '@/modules/backup-archive/types/vm-backup-archive-restore-files-crumb.type.ts'
import UiBreadcrumb from '@core/components/ui/breadcrumb/UiBreadcrumb.vue'
import { computed, h } from 'vue'

const { rootLabel, segments } = defineProps<{
  rootLabel: string
  segments: string[]
}>()

const emit = defineEmits<{
  navigate: [depth: number]
}>()

const MAX_VISIBLE_CRUMBS = 4

const crumbs = computed<VmBackupArchiveRestoreFilesCrumb[]>(() => {
  const folders: VmBackupArchiveRestoreFilesFolder[] = [
    { label: rootLabel, depth: 0 },
    ...segments.map((segment, index) => ({ label: segment, depth: index + 1 })),
  ]

  const visibleFolders = folders.length > MAX_VISIBLE_CRUMBS ? [folders[0], null, ...folders.slice(-2)] : folders

  return visibleFolders.map((folder, index) =>
    folder === null
      ? { type: 'ellipsis', items: folders.slice(1, -2) }
      : { type: 'folder', ...folder, isLast: index === visibleFolders.length - 1 }
  )
})

const renderBreadcrumb = () =>
  h(UiBreadcrumb, { size: 'small' }, () =>
    crumbs.value.map(crumb =>
      h(VmBackupArchiveRestoreFilesBreadcrumbItem, { crumb, onNavigate: (depth: number) => emit('navigate', depth) })
    )
  )
</script>
