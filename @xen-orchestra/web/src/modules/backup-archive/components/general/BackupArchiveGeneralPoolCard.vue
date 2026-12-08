<template>
  <UiCard>
    <UiTitle>
      {{ t('pool') }}
    </UiTitle>
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow :label="t('name')">
        <template #value>
          <UiLink
            v-if="pool !== undefined"
            size="medium"
            icon="object:pool"
            :to="{ name: '/pool/[id]/dashboard', params: { id: pool.id } }"
          >
            {{ backupArchive.pool.name_label }}
          </UiLink>
          <template v-else>{{ backupArchive.pool.name_label }}</template>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('id')">
        <template #value>
          <VtsCodeSnippet :content="backupArchive.pool.uuid" copy />
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('description')" :value="backupArchive.pool.name_description" />
      <VtsTabularKeyValueRow :label="t('tags')">
        <template v-if="backupArchive.pool.tags.length > 0" #value>
          <UiTagsList>
            <VtsTag v-for="tag in backupArchive.pool.tags" :key="tag" :value="tag" />
          </UiTagsList>
        </template>
      </VtsTabularKeyValueRow>
    </VtsTabularKeyValueList>
  </UiCard>
</template>

<script setup lang="ts">
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import { type FrontXoPool, useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import VtsCodeSnippet from '@core/components/code-snippet/VtsCodeSnippet.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { useI18n } from 'vue-i18n'

const { backupArchive } = defineProps<{ backupArchive: FrontXoPoolBackupArchive }>()

const { t } = useI18n()

const { useGetPoolById } = useXoPoolCollection()

const pool = useGetPoolById(() => backupArchive.pool.uuid as FrontXoPool['id'])
</script>
