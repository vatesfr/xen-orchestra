<template>
  <UiPanelCard>
    <UiPanelCardTitle
      :id="disk.uuid"
      size="medium"
      :label="disk.name || t('unknown')"
      :to="snapshotRoute"
      icon="object:vdi-snapshot"
    />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('size-on-disk') }}</template>
        <template #value>{{ formattedSizeOnDisk }}</template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('delta') }}</template>
        <template v-if="disk.isDifferencing !== undefined" #value>
          <VtsStatus :status="disk.isDifferencing" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import {
  type FrontXoVdiSnapshot,
  useXoVdiSnapshotCollection,
} from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatSize } from '@core/utils/size.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { disk } = defineProps<{
  disk: FrontXoVmBackupArchive['disks'][number]
}>()

const { t } = useI18n()

const { useGetVdiSnapshotById } = useXoVdiSnapshotCollection()

const snapshot = useGetVdiSnapshotById(() => disk.uuid as FrontXoVdiSnapshot['id'])

const snapshotRoute = computed(() =>
  snapshot.value !== undefined ? { name: '/vdi/[id]/general' as const, params: { id: snapshot.value.id } } : undefined
)

const formattedSizeOnDisk = computed(() => (disk.sizeOnDisk !== undefined ? formatSize(disk.sizeOnDisk, 2) : undefined))
</script>
