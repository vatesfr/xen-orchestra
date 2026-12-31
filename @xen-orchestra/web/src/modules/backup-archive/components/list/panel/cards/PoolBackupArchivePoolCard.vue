<template>
  <UiPanelCard>
    <UiPanelCardTitle size="medium" :label="t('pool')" />
    <VtsCardRowList>
      <VtsCardRowKeyValue>
        <template #key>{{ t('name') }}</template>
        <template #value>
          <UiLink
            v-if="pool !== undefined"
            size="small"
            icon="object:pool"
            :to="{ name: '/pool/[id]/dashboard', params: { id: pool.id } }"
          >
            {{ backupArchive.pool.name_label }}
          </UiLink>
          <template v-else>{{ backupArchive.pool.name_label }}</template>
        </template>
        <template #addons>
          <VtsCopyButton :value="backupArchive.pool.name_label" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('id') }}</template>
        <template #value>
          <div v-tooltip class="text-ellipsis">{{ backupArchive.pool.uuid }}</div>
        </template>
        <template #addons>
          <VtsCopyButton :value="backupArchive.pool.uuid" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('description') }}</template>
        <template #value>{{ backupArchive.pool.name_description }}</template>
        <template v-if="backupArchive.pool.name_description" #addons>
          <VtsCopyButton :value="backupArchive.pool.name_description" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue align-top>
        <template #key>{{ t('tags') }}</template>
        <template #value>
          <UiTagsList v-if="backupArchive.pool.tags.length > 0">
            <VtsTag v-for="tag in backupArchive.pool.tags" :key="tag" :value="tag" />
          </UiTagsList>
        </template>
        <template v-if="backupArchive.pool.tags.length > 0" #addons>
          <VtsCopyButton :value="backupArchive.pool.tags.join(', ')" />
        </template>
      </VtsCardRowKeyValue>
    </VtsCardRowList>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{
  backupArchive: FrontXoPoolBackupArchive
}>()

const { t } = useI18n()

const { useGetPoolById } = useXoPoolCollection()

const pool = useGetPoolById(() => backupArchive.pool.uuid as FrontXoPool['id'])
</script>
