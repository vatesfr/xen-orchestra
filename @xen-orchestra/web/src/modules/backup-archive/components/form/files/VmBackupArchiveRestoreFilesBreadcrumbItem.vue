<template>
  <VtsResponsiveMenu v-if="crumb.type === 'ellipsis'" :title="t('hidden-folders')" placement="bottom-start">
    <template #trigger="{ open, isOpen, bindings }">
      <UiButtonIcon
        v-bind="bindings"
        :aria-label="t('show-hidden-folders')"
        icon="fa:ellipsis"
        accent="brand"
        size="small"
        :selected="isOpen"
        @click="open($event)"
      />
    </template>
    <MenuItem
      v-for="item of crumb.items"
      :key="item.depth"
      accent="neutral"
      icon="fa:folder-closed"
      @click="emit('navigate', item.depth)"
    >
      {{ item.label }}
    </MenuItem>
  </VtsResponsiveMenu>
  <UiButton
    v-else-if="!crumb.isLast"
    variant="tertiary"
    accent="brand"
    size="small"
    @click="emit('navigate', crumb.depth)"
  >
    {{ crumb.label }}
  </UiButton>
  <span v-else aria-current="location">{{ crumb.label }}</span>
</template>

<script lang="ts" setup>
import type { VmBackupArchiveRestoreFilesCrumb } from '@/modules/backup-archive/types/vm-backup-archive-restore-files-crumb.type.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import VtsResponsiveMenu from '@core/components/menu/VtsResponsiveMenu.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  crumb: VmBackupArchiveRestoreFilesCrumb
}>()

const emit = defineEmits<{
  navigate: [depth: number]
}>()

const { t } = useI18n()
</script>
