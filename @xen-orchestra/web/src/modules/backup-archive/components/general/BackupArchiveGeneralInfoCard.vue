<template>
  <UiCard>
    <UiTitle>
      {{ t('general-information') }}
    </UiTitle>
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow :label="t('uuid')">
        <template #value>
          <VtsCodeSnippet :content="backupArchive.id" copy />
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('date')" :value="formattedDate" />
      <VtsTabularKeyValueRow v-if="vmRow !== undefined" :label="t('vm')">
        <template #value>
          <UiLink v-if="vmRow.link !== undefined" size="medium" :icon="vmRow.link.icon" :to="vmRow.link.to">
            {{ vmRow.name }}
          </UiLink>
          <template v-else>{{ vmRow.name }}</template>
        </template>
      </VtsTabularKeyValueRow>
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
      <VtsTabularKeyValueRow :label="t('type')" :value="typeLabel" />
      <VtsTabularKeyValueRow v-if="backupArchive.type === 'xo-vm-backup'" :label="t('tags')">
        <template v-if="backupArchive.tags.length > 0" #value>
          <UiTagsList>
            <VtsTag v-for="tag in backupArchive.tags" :key="tag" :value="tag" />
          </UiTagsList>
        </template>
      </VtsTabularKeyValueRow>
    </VtsTabularKeyValueList>
  </UiCard>
</template>

<script setup lang="ts">
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import VtsCodeSnippet from '@core/components/code-snippet/VtsCodeSnippet.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{ backupArchive: FrontXoBackupArchive }>()

const { t } = useI18n()

const { getVmById } = useXoVmCollection()

const { useGetBackupJobById } = useXoBackupJobCollection()

const { useGetBackupRepositoryById } = useXoBackupRepositoryCollection()

const { buildXo5Route } = useXoRoutes()

const formattedDate = computed(() => formatDateTime(backupArchive.timestamp))

const vmRow = computed(() => {
  if (backupArchive.type !== 'xo-vm-backup') {
    return undefined
  }

  const vm = getVmById(backupArchive.vm.uuid as FrontXoVm['id'])

  return {
    name: vm?.name_label ?? backupArchive.vm.name_label,
    link:
      vm !== undefined
        ? { icon: getVmIcon(vm), to: { name: '/vm/[id]/dashboard', params: { id: vm.id } } as const }
        : undefined,
  }
})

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

const typeLabel = computed(() => {
  switch (backupArchive.type) {
    case 'xo-vm-backup':
      return backupArchive.mode === 'delta' ? t('incremental') : t('full')
    case 'xo-pool-metadata-backup':
      return t('backup:pool-metadata')
    default:
      return t('backup:xo-config')
  }
})
</script>
