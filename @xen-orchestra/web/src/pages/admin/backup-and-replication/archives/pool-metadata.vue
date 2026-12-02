<template>
  <VtsContentSidePanel>
    <div class="container">
      <UiCard>
        <PoolBackupArchivesTable
          :backup-archives
          :busy="!areBackupArchivesReady"
          :error="hasBackupRepositoryFetchError || hasBackupArchiveFetchError"
        />
      </UiCard>
    </div>

    <template #panel>
      <PoolBackupArchiveSidePanel :backup-archive="selectedBackupArchive" @close="selectedBackupArchive = undefined" />
    </template>
  </VtsContentSidePanel>
</template>

<script setup lang="ts">
import PoolBackupArchiveSidePanel from '@/modules/backup-archive/components/list/panel/PoolBackupArchiveSidePanel.vue'
import PoolBackupArchivesTable from '@/modules/backup-archive/components/list/PoolBackupArchivesTable.vue'
import {
  type FrontXoPoolBackupArchive,
  useXoPoolBackupArchiveCollection,
} from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'

const { backupRepositories, areBackupRepositoriesReady, hasBackupRepositoryFetchError } =
  useXoBackupRepositoryCollection()

const { backupArchives, areBackupArchivesReady, hasBackupArchiveFetchError, getBackupArchiveById } =
  useXoPoolBackupArchiveCollection({ isEnabled: areBackupRepositoriesReady }, () =>
    backupRepositories.value.map(br => br.id)
  )

const selectedBackupArchive = useRouteQuery<FrontXoPoolBackupArchive | undefined>('id', {
  toData: id => getBackupArchiveById(id as FrontXoPoolBackupArchive['id']),
  toQuery: backupArchive => backupArchive?.id ?? '',
})
</script>

<style scoped lang="postcss">
.container {
  height: fit-content;
  margin: 0.8rem;
}
</style>
