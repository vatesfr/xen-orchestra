<template>
  <UiPanelCard>
    <UiPanelCardTitle size="medium" :label="variant.title" :counter="{ value: 1, accent: variant.accent }" />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('message') }}</template>
        <template #value>{{ error.message }}</template>
        <template v-if="error.message" #addons>
          <VtsCopyButton :value="String(error.message)" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue v-if="errorContext.srId !== undefined">
        <template #key>{{ t('target-sr') }}</template>
        <template #value>
          <SrLink v-if="sr !== undefined" :sr />
          <template v-else>{{ errorContext.srId }}</template>
        </template>
        <template #addons>
          <VtsCopyButton :value="sr?.name_label ?? errorContext.srId" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue v-if="errorContext.brId !== undefined">
        <template #key>{{ t('target-br') }}</template>
        <template #value>
          <UiLink
            v-if="br !== undefined"
            size="small"
            :icon="brIcon"
            :to="{ name: '/admin/backup-repository/[id]/general', params: { id: br.id } }"
          >
            {{ br.name }}
          </UiLink>
          <template v-else>{{ errorContext.brId }}</template>
        </template>
        <template #addons>
          <VtsCopyButton :value="br?.name ?? errorContext.brId" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue v-if="errorContext.vmId !== undefined">
        <template #key>{{ t('vm-name') }}</template>
        <template #value>
          <UiLink
            v-if="vm !== undefined"
            size="small"
            :icon="getVmIcon(vm)"
            :to="{ name: '/vm/[id]/dashboard', params: { id: vm.id } }"
          >
            {{ vm.name_label }}
          </UiLink>
          <template v-else>{{ errorContext.vmId }}</template>
        </template>
        <template #addons>
          <VtsCopyButton :value="vm?.name_label ?? errorContext.vmId" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
    <UiLogEntryViewer :content="error" :label="variant.viewerLabel" size="small" :accent="variant.accent" />
  </UiPanelCard>
</template>

<script lang="ts" setup>
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import { getBackupLogErrorContext } from '@/modules/backup-log/utils/xo-backup-log.util.ts'
import { useXoBackupRepositoryParsedUrl } from '@/modules/backup-repository/composables/use-xo-backup-repository-parsed-url.composable.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { getBackupRepositoryIcon } from '@/modules/backup-repository/utils/xo-backup-repository.util.ts'
import SrLink from '@/modules/storage-repository/components/SrLink.vue'
import { useXoSrCollection } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiLogEntryViewer from '@core/components/ui/log-entry-viewer/UiLogEntryViewer.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupLog } = defineProps<{
  backupLog: FrontXoBackupLog
  error: NonNullable<FrontXoTask['result']>
}>()

const { t } = useI18n()

const { useGetSrById } = useXoSrCollection()

const { useGetBackupRepositoryById } = useXoBackupRepositoryCollection()

const { useGetVmById } = useXoVmCollection()

const variant = computed(() =>
  backupLog.status === 'skipped'
    ? { title: t('warnings'), viewerLabel: t('api-warning-details'), accent: 'warning' as const }
    : { title: t('errors'), viewerLabel: t('api-error-details'), accent: 'danger' as const }
)

const errorContext = computed(() => getBackupLogErrorContext(backupLog))

const sr = useGetSrById(() => errorContext.value.srId)

const br = useGetBackupRepositoryById(() => errorContext.value.brId)

const parsedBrUrl = useXoBackupRepositoryParsedUrl(br)

const brIcon = computed(() => (br.value !== undefined ? getBackupRepositoryIcon(br.value, parsedBrUrl.value?.type) : undefined))

const vm = useGetVmById(() => errorContext.value.vmId)
</script>
