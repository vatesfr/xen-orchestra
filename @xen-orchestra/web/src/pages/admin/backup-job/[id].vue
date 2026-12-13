<template>
  <VtsStateHero v-if="!areBackupJobsReady" format="page" type="busy" size="large" />
  <VtsStateHero v-else-if="!backupJob" format="page" type="not-found" size="large">
    {{ t('object-not-found', { id: route.params.id }) }}
  </VtsStateHero>
  <RouterView v-else v-slot="{ Component }">
    <BackupJobHeader v-if="uiStore.hasUi" :backup-job />
    <component :is="Component" :backup-job />
  </RouterView>
</template>

<script lang="ts" setup>
import BackupJobHeader from '@/modules/backup-job/components/header/BackupJobHeader.vue'
import {
  type FrontAnyXoBackupJob,
  useXoBackupJobCollection,
} from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { useDefaultTab } from '@core/composables/default-tab.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

useDefaultTab('/admin/backup-job/[id]', 'logs')

const route = useRoute<'/admin/backup-job/[id]'>()

const uiStore = useUiStore()

const { t } = useI18n()

const { areBackupJobsReady, useGetBackupJobById } = useXoBackupJobCollection()

const backupJob = useGetBackupJobById(() => route.params.id as FrontAnyXoBackupJob['id'])
</script>
