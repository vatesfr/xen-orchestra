<template>
  <UiPanelCard>
    <UiPanelCardTitle size="medium" :label="t('vdis')" :counter="backupArchive.disks.length" />
    <table class="simple-table">
      <thead>
        <tr>
          <th class="typo-body-regular-small">{{ t('vdi') }}</th>
          <th class="typo-body-regular-small size">{{ t('size-on-disk') }}</th>
          <th class="typo-body-regular-small delta">{{ t('delta') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="disk in disks" :key="disk.id" class="typo-body-regular-small">
          <td>
            <UiLink
              v-if="disk.snapshot !== undefined"
              size="small"
              :icon="disk.icon"
              :to="{ name: '/vdi/[id]/general', params: { id: disk.snapshot.id } }"
              class="name"
            >
              <span v-tooltip class="text-ellipsis">{{ disk.name || t('unknown') }}</span>
            </UiLink>
            <div v-else class="name">
              <VtsIcon name="object:vdi" size="medium" />
              <span v-tooltip class="text-ellipsis">{{ disk.name || t('unknown') }}</span>
            </div>
          </td>
          <td class="size">{{ disk.formattedSizeOnDisk }}</td>
          <td class="delta">
            <div v-if="disk.isDifferencing !== undefined" class="delta-status">
              <VtsStatus :status="disk.isDifferencing" icon-only />
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import { useXoVbdCollection } from '@/modules/vbd/remote-resources/use-xo-vbd-collection.ts'
import {
  type FrontXoVdiSnapshot,
  useXoVdiSnapshotCollection,
} from '@/modules/vdi/remote-resources/use-xo-vdi-snapshot-collection.ts'
import { getVdiIcon } from '@/modules/vdi/utils/xo-vdi.util.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { formatSize } from '@core/utils/size.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoVmBackupArchive
}>()

const { t } = useI18n()

const { getVdiSnapshotById } = useXoVdiSnapshotCollection()

const { getVbdsByIds } = useXoVbdCollection()

const disks = computed(() =>
  backupArchive.disks.map(disk => {
    const snapshot = getVdiSnapshotById(disk.uuid as FrontXoVdiSnapshot['id'])

    return {
      ...disk,
      snapshot,
      icon: snapshot !== undefined ? getVdiIcon(getVbdsByIds(snapshot.$VBDs)) : undefined,
      formattedSizeOnDisk: disk.sizeOnDisk !== undefined ? formatSize(disk.sizeOnDisk, 2) : undefined,
    }
  })
)
</script>

<style lang="postcss" scoped>
.simple-table {
  width: 100%;
  table-layout: fixed;
  border-spacing: 0;

  th {
    text-align: start;
    color: var(--color-neutral-txt-secondary);
  }

  td {
    padding-block: 0.4rem;
    color: var(--color-neutral-txt-primary);
  }

  .size {
    width: 11rem;
    padding-inline-start: 1.6rem;
    text-align: end;
  }

  .delta {
    width: 6rem;
    text-align: center;
  }

  .delta-status {
    display: flex;
    justify-content: center;
  }

  .name {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    min-width: 0;
  }
}
</style>
