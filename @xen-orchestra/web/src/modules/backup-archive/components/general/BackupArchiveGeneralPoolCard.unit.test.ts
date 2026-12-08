import BackupArchiveGeneralPoolCard from '@/modules/backup-archive/components/general/BackupArchiveGeneralPoolCard.vue'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createPool } from '@/test/create-pool.ts'
import { findCopiedValues, findLabelledValues, findTags } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'

mockXoCollections('pool')

beforeEach(() => {
  xoCollectionsMock.reset()
})

function mountCard(backupArchive: FrontXoPoolBackupArchive = createPoolBackupArchive()) {
  return mount(BackupArchiveGeneralPoolCard, {
    props: { backupArchive },
    global: createGlobalTestConfig(),
  })
}

it('shows the pool as it was at backup time, without link when it is no longer in XO', () => {
  const wrapper = mountCard()

  expect(findLabelledValues(wrapper)).toEqual({
    [t('name')]: 'Archived pool',
    [t('id')]: 'pool-789',
    [t('description')]: 'Pool at backup time',
    [t('tags')]: '',
  })
  expect(findLinks(wrapper)).toEqual([])
})

it('links the pool still in XO to its dashboard', () => {
  xoCollectionsMock.pools.value = [createPool({ id: 'pool-789' as FrontXoPool['id'] })]

  expect(findLinks(mountCard())).toEqual([['Archived pool', '/pool/pool-789/dashboard']])
})

it('copies the id of the pool', () => {
  expect(findCopiedValues(mountCard())).toEqual({ [t('id')]: 'pool-789' })
})

it('shows the tags of the pool', () => {
  expect(findTags(mountCard(createPoolBackupArchive({}, { tags: ['prod'] })))).toEqual(['prod'])
})
