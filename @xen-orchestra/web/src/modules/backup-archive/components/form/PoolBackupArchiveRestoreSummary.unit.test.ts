import PoolBackupArchiveRestoreSummary from '@/modules/backup-archive/components/form/PoolBackupArchiveRestoreSummary.vue'
import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createBr } from '@/test/create-br.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createPool } from '@/test/create-pool.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { computed, ref } from 'vue'

const br = ref<FrontXoBackupRepository>()

mockXoCollections('pool')

mockModule(import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'), () => ({
  useXoBackupRepositoryCollection: (() => ({
    useGetBackupRepositoryById: () => computed(() => br.value),
  })) as unknown as typeof useXoBackupRepositoryCollection,
}))

const backupArchive = createPoolBackupArchive()

beforeEach(() => {
  xoCollectionsMock.reset()
  br.value = undefined
})

function findSummaryValues() {
  return mountWithProps(PoolBackupArchiveRestoreSummary, { backupArchive })
    .findAll('dd')
    .map(value => value.text())
}

it('shows the current names of the pool and of the BR, and the date of the backup archive', () => {
  xoCollectionsMock.pools.value = [createPool({ id: 'pool-789' as FrontXoPool['id'], name_label: 'Current pool' })]
  br.value = createBr({ name: 'NFS repository' })

  expect(findSummaryValues()).toEqual(['Current pool', formatDateTime(backupArchive.timestamp), 'NFS repository'])
})

it('shows the pool name kept in the archive and the BR id when they are no longer in XO', () => {
  expect(findSummaryValues()).toEqual([
    'Archived pool',
    formatDateTime(backupArchive.timestamp),
    'backup-repository-123',
  ])
})
