<template>
  <UiPanelCard class="proxy-used-by-card">
    <UiPanelCardTitle size="medium" :label="t('used-by')" :counter="usedByCounter" />
    <span v-if="!hasBackupJobs && !hasBackupRepositories" class="typo-body-regular-small">
      {{ t('no-backup-job-or-repository-uses-proxy') }}
    </span>
    <div v-if="hasBackupJobs" class="section">
      <UiPanelCardTitle size="small" :label="t('backup-jobs')" :counter="proxyBackupJobs.length" class="subtitle" />
      <UiCollapsibleList tag="ul" :total-items="proxyBackupJobs.length">
        <li v-for="backupJob of proxyBackupJobs" :key="backupJob.id">
          <UiLink
            size="small"
            icon="object:backup-job"
            :to="{ name: '/admin/backup-and-replication/jobs', query: { id: backupJob.id } }"
          >
            {{ backupJob.name ?? t('untitled') }}
          </UiLink>
        </li>
      </UiCollapsibleList>
    </div>
    <VtsDivider v-if="hasBackupJobs && hasBackupRepositories" type="stretch" />
    <div v-if="hasBackupRepositories" class="section">
      <UiPanelCardTitle
        size="small"
        :label="t('backup-repositories')"
        :counter="proxyBackupRepositories.length"
        class="subtitle"
      />
      <UiCollapsibleList tag="ul" :total-items="proxyBackupRepositories.length">
        <BackupJobTargetsBrItem v-for="br of proxyBackupRepositories" :key="br.id" :br />
      </UiCollapsibleList>
    </div>
  </UiPanelCard>
</template>

<script lang="ts" setup>
import BackupJobTargetsBrItem from '@/modules/backup-job/components/list/panel/card-items/BackupJobTargetsBrItem.vue'
import { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import VtsDivider from '@core/components/divider/VtsDivider.vue'
import UiCollapsibleList from '@core/components/ui/collapsible-list/UiCollapsibleList.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { t } = useI18n()

const { backupJobs } = useXoBackupJobCollection()

const { backupRepositories } = useXoBackupRepositoryCollection()

const proxyBackupJobs = computed(() => backupJobs.value.filter(backupJob => backupJob.proxy === proxy.id))

const proxyBackupRepositories = computed(() => backupRepositories.value.filter(br => br.proxy === proxy.id))

const hasBackupJobs = computed(() => proxyBackupJobs.value.length > 0)

const hasBackupRepositories = computed(() => proxyBackupRepositories.value.length > 0)

const usedByCounter = computed(() => {
  const count = proxyBackupJobs.value.length + proxyBackupRepositories.value.length

  return count > 0 ? count : undefined
})
</script>

<style scoped lang="postcss">
.proxy-used-by-card {
  .section {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;

    .subtitle {
      margin-block-end: 1.6rem;
    }
  }
}
</style>
