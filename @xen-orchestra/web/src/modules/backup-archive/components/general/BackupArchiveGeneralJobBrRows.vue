<template>
  <VtsTabularKeyValueRow :label="t('job')">
    <template #value>
      <UiLink v-if="job !== undefined" size="medium" icon="object:backup-job" :href="jobHref">
        {{ jobName }}
      </UiLink>
      <template v-else>{{ jobName }}</template>
    </template>
  </VtsTabularKeyValueRow>
  <VtsTabularKeyValueRow :label="t('br')">
    <template #value>
      <UiLink
        v-if="br !== undefined"
        size="medium"
        :icon="brIcon"
        :to="{ name: '/admin/backup-repository/[id]/general', params: { id: br.id } }"
      >
        {{ br.name }}
      </UiLink>
      <template v-else>{{ backupArchive.backupRepository }}</template>
    </template>
  </VtsTabularKeyValueRow>
</template>

<script setup lang="ts">
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{ backupArchive: FrontXoBackupArchive }>()

const { t } = useI18n()

const { useGetBackupJobById } = useXoBackupJobCollection()

const { useGetBackupRepositoryById } = useXoBackupRepositoryCollection()

const { buildXo5Route } = useXoRoutes()

const job = useGetBackupJobById(() => backupArchive.jobId)

const jobHref = computed(() => buildXo5Route(`/backup/${backupArchive.jobId}/edit`))

const jobName = computed(
  () =>
    job.value?.name ??
    (backupArchive.type !== 'xo-vm-backup' ? backupArchive.jobName : undefined) ??
    backupArchive.jobId
)

const br = useGetBackupRepositoryById(() => backupArchive.backupRepository)

const parsedBrUrl = useXoBackupRepositoryParsedUrl(br)

const brIcon = computed(() => (br.value !== undefined ? getBackupRepositoryIcon(br.value, parsedBrUrl.value?.type) : undefined))
</script>
