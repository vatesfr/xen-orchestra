<template>
  <UiCard>
    <UiTitle>
      {{ t('general-information') }}
    </UiTitle>
    <VtsColumns :columns="1">
      <VtsColumn>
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
          <BackupArchiveGeneralJobBrRows v-if="!isXoConfig" :backup-archive />
          <VtsTabularKeyValueRow :label="t('type')" :value="typeLabel" />
          <VtsTabularKeyValueRow v-if="backupArchive.type === 'xo-vm-backup'" :label="t('tags')">
            <template v-if="backupArchive.tags.length > 0" #value>
              <UiTagsList>
                <VtsTag v-for="tag in backupArchive.tags" :key="tag" :value="tag" />
              </UiTagsList>
            </template>
          </VtsTabularKeyValueRow>
        </VtsTabularKeyValueList>
      </VtsColumn>
      <VtsColumn v-if="isXoConfig">
        <VtsTabularKeyValueList>
          <BackupArchiveGeneralJobBrRows :backup-archive />
        </VtsTabularKeyValueList>
      </VtsColumn>
    </VtsColumns>
  </UiCard>
</template>

<script setup lang="ts">
import BackupArchiveGeneralJobBrRows from '@/modules/backup-archive/components/general/BackupArchiveGeneralJobBrRows.vue'
import type { FrontXoBackupArchive } from '@/modules/backup-archive/types/xo-backup-archive.type.ts'
import { type FrontXoVm, useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsCodeSnippet from '@core/components/code-snippet/VtsCodeSnippet.vue'
import VtsColumn from '@core/components/column/VtsColumn.vue'
import VtsColumns from '@core/components/columns/VtsColumns.vue'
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

const formattedDate = computed(() => formatDateTime(backupArchive.timestamp))

const isXoConfig = computed(() => backupArchive.type === 'xo-config-backup')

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
