<template>
  <UiPanelCard>
    <UiPanelCardTitle
      :id="backupArchive.id"
      size="medium"
      :label="jobName"
      :to="job !== undefined ? { name: '/admin/backup-and-replication/jobs', query: { id: job.id } } : undefined"
      icon="object:backup-job"
    />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('date') }}</template>
        <template #value>{{ formattedDate }}</template>
        <template #addons>
          <VtsCopyButton :value="formattedDate" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('job') }}</template>
        <template #value>
          <UiLink
            v-if="job !== undefined"
            size="small"
            icon="object:backup-job"
            :to="{ name: '/admin/backup-and-replication/jobs', query: { id: job.id } }"
          >
            {{ jobName }}
          </UiLink>
          <template v-else>{{ jobName }}</template>
        </template>
        <template #addons>
          <VtsCopyButton :value="jobName" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('br') }}</template>
        <template #value>
          <UiLink
            v-if="br !== undefined"
            size="small"
            :icon="getBackupRepositoryIcon(br, parsedBrUrl?.type)"
            :to="{ name: '/admin/backup-repository/[id]/general', params: { id: br.id } }"
          >
            {{ br.name }}
          </UiLink>
          <template v-else>{{ backupArchive.backupRepository }}</template>
        </template>
        <template #addons>
          <VtsCopyButton :value="br?.name ?? backupArchive.backupRepository" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('type') }}</template>
        <template #value>{{ t('backup:xo-config') }}</template>
        <template #addons>
          <VtsCopyButton :value="t('backup:xo-config')" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('tags') }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('immutable') }}</template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoConfigBackupArchive
}>()

const { t } = useI18n()

const { useGetBackupJobById } = useXoBackupJobCollection()

const { useGetBackupRepositoryById } = useXoBackupRepositoryCollection()

const job = useGetBackupJobById(() => backupArchive.jobId)

const jobName = computed(() => job.value?.name ?? backupArchive.jobName ?? backupArchive.jobId)

const br = useGetBackupRepositoryById(() => backupArchive.backupRepository)

const parsedBrUrl = useXoBackupRepositoryParsedUrl(br)

const formattedDate = computed(() => formatDateTime(backupArchive.timestamp))
</script>
