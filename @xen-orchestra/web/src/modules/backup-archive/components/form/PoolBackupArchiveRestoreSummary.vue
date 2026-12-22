<template>
  <UiCard class="pool-backup-archive-restore-summary">
    <dl class="items">
      <div class="item">
        <dt class="typo-body-regular-small secondary">{{ t('pool') }}</dt>
        <dd class="typo-body-bold-small value">
          <VtsIcon name="object:pool" size="medium" />
          {{ poolName }}
        </dd>
      </div>
      <div class="item">
        <dt class="typo-body-regular-small secondary">{{ t('restore-point') }}</dt>
        <dd class="typo-body-bold-small value">
          <VtsIcon name="fa:calendar" size="medium" />
          {{ formattedDate }}
        </dd>
      </div>
      <div class="item">
        <dt class="typo-body-regular-small secondary">{{ t('backup-repository') }}</dt>
        <dd class="typo-body-bold-small value">
          <VtsIcon name="object:br" size="medium" />
          {{ br?.name ?? backupArchive.backupRepository }}
        </dd>
      </div>
    </dl>
  </UiCard>
</template>

<script lang="ts" setup>
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoPoolBackupArchive
}>()

const { t } = useI18n()

const { useGetPoolById } = useXoPoolCollection()

const { useGetBackupRepositoryById } = useXoBackupRepositoryCollection()

const pool = useGetPoolById(() => backupArchive.pool.uuid as FrontXoPool['id'])

const br = useGetBackupRepositoryById(() => backupArchive.backupRepository)

const poolName = computed(() => pool.value?.name_label ?? backupArchive.pool.name_label)

const formattedDate = computed(() => formatDateTime(backupArchive.timestamp))
</script>

<style lang="postcss" scoped>
.pool-backup-archive-restore-summary {
  padding: 1.6rem;

  .items {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr));
    gap: 1.6rem;
  }

  .item {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    min-width: 0;
  }

  .secondary {
    color: var(--color-neutral-txt-secondary);
  }

  .value {
    display: flex;
    align-items: center;
    gap: 0.8rem;
  }
}
</style>
