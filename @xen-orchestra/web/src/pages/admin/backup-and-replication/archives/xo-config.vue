<template>
  <VtsContentSidePanel>
    <div class="container">
      <UiCard>
        <ConfigBackupArchivesTable
          :backup-archives
          :busy="!areBackupArchivesReady"
          :error="hasBackupRepositoryFetchError || hasBackupArchiveFetchError"
        />
      </UiCard>
    </div>

    <template #panel>
      <ConfigBackupArchiveSidePanel
        :backup-archive="selectedBackupArchive"
        @close="selectedBackupArchive = undefined"
      />
    </template>
  </VtsContentSidePanel>
</template>

<script setup lang="ts">
import ConfigBackupArchivesTable from '@/modules/backup-archive/components/list/ConfigBackupArchivesTable.vue'
import ConfigBackupArchiveSidePanel from '@/modules/backup-archive/components/list/panel/ConfigBackupArchiveSidePanel.vue'
import {
  type FrontXoConfigBackupArchive,
  useXoConfigBackupArchiveCollection,
} from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'

const { backupRepositories, areBackupRepositoriesReady, hasBackupRepositoryFetchError } =
  useXoBackupRepositoryCollection()

const { backupArchives, areBackupArchivesReady, hasBackupArchiveFetchError, getBackupArchiveById } =
  useXoConfigBackupArchiveCollection({ isEnabled: areBackupRepositoriesReady }, () =>
    backupRepositories.value.map(br => br.id)
  )

const selectedBackupArchive = useRouteQuery<FrontXoConfigBackupArchive | undefined>('id', {
  toData: id => getBackupArchiveById(id as FrontXoConfigBackupArchive['id']),
  toQuery: backupArchive => backupArchive?.id ?? '',
})
</script>

<style scoped lang="postcss">
.container {
  height: fit-content;
  margin: 0.8rem;
}
</style>
