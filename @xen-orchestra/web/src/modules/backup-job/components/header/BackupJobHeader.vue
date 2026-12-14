<template>
  <BackupJobHeaderBreadcrumb :job-name />
  <UiHeadBar icon="object:backup-job">
    {{ jobName }}
    <template #actions>
      <BackupJobHeaderActions :backup-job />
    </template>
  </UiHeadBar>
  <TabList>
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/admin/backup-job/[id]/logs', params: { id: backupJob.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('logs') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/admin/backup-job/[id]/configuration', params: { id: backupJob.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('configuration') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink
      v-if="backupJob.type === 'backup'"
      v-slot="{ isActive, href }"
      :to="{ name: '/admin/backup-job/[id]/backed-up-vms', params: { id: backupJob.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('backed-up-vms') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/admin/backup-job/[id]/backup-targets', params: { id: backupJob.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('backup-targets') }}
      </UiTabItem>
    </RouterLink>
  </TabList>
</template>

<script setup lang="ts">
import BackupJobHeaderActions from '@/modules/backup-job/components/actions/BackupJobHeaderActions.vue'
import BackupJobHeaderBreadcrumb from '@/modules/backup-job/components/header/BackupJobHeaderBreadcrumb.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import TabList from '@core/components/tab-list/TabList.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupJob } = defineProps<{ backupJob: FrontAnyXoBackupJob }>()

const { t } = useI18n()

const jobName = computed(() => backupJob.name ?? t('untitled'))
</script>
