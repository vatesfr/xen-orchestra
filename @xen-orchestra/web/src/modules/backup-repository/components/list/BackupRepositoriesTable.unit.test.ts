import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import BackupRepositoriesTable from '@/modules/backup-repository/components/list/BackupRepositoriesTable.vue'
import type { FrontXoBackupRepository } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createBr } from '@/test/create-br.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { benchmarkJobMock } from '@/test/mock-backup-repository-benchmark-job.ts'
import { mockXoProxyCollection, proxyCollectionMock } from '@/test/mock-xo-proxy-collection.ts'
import { mockXoTaskUtils } from '@/test/mock-xo-task-utils.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { describeColumnVisibility } from '@/test/table-column-visibility.ts'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

mockXoProxyCollection()

mockXoTaskUtils()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({ backupJobs: ref([]) })) as unknown as typeof useXoBackupJobCollection,
}))

beforeEach(() => {
  proxyCollectionMock.reset()
  benchmarkJobMock.reset()
})

describeColumnVisibility({
  mountTable: router =>
    mount(BackupRepositoriesTable, {
      props: {
        brs: [
          createBr({ id: 'br-1' as FrontXoBackupRepository['id'], name: 'Remote', url: 'nfs://10.0.0.1:/backups' }),
          createBr({ id: 'br-2' as FrontXoBackupRepository['id'], name: 'Disk', url: 'file:///mnt/backups' }),
        ],
        busy: false,
        error: false,
      },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'brs',
  column: { id: 'type', label: t('type') },
  sort: { rowLabel: t('backup-repository'), whileShown: ['Disk', 'Remote'], onceHidden: ['Remote', 'Disk'] },
})
