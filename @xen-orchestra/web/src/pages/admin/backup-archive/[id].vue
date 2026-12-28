<template>
  <VtsStateHero
    v-if="!isBackupArchiveReady && !hasBackupArchiveError"
    format="page"
    type="busy"
    size="large"
  />
  <VtsStateHero v-else-if="!backupArchive" format="page" type="not-found" size="large">
    {{ t('object-not-found', { id: route.params.id }) }}
  </VtsStateHero>
  <RouterView v-else v-slot="{ Component }">
    <BackupArchiveHeader v-if="uiStore.hasUi" :backup-archive />
    <component :is="Component" :backup-archive />
  </RouterView>
</template>

<script lang="ts" setup>
import BackupArchiveHeader from '@/modules/backup-archive/components/header/BackupArchiveHeader.vue'
import { useXoBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-backup-archive.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { useDefaultTab } from '@core/composables/default-tab.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

useDefaultTab('/admin/backup-archive/[id]', 'general')

const route = useRoute<'/admin/backup-archive/[id]'>()

const uiStore = useUiStore()

const { t } = useI18n()

const { backupArchive, isBackupArchiveReady, hasBackupArchiveError } = useXoBackupArchive({}, () => route.params.id)
</script>
