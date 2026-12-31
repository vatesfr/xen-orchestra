import PoolBackupArchivePoolCard from '@/modules/backup-archive/components/list/panel/cards/PoolBackupArchivePoolCard.vue'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createPool } from '@/test/create-pool.ts'
import { findCardLabelledValues, findCardRowLabels, getCardRowLink } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import VtsTag from '@core/components/tag/VtsTag.vue'
import { mount } from '@vue/test-utils'

mockXoCollections('pool')

beforeEach(() => {
  xoCollectionsMock.reset()
})

function mountCard(backupArchive: FrontXoPoolBackupArchive = createPoolBackupArchive()) {
  return mount(PoolBackupArchivePoolCard, {
    props: { backupArchive },
    global: createGlobalTestConfig(),
  })
}

it('lists the name, id, description and tags of the pool, each with its label', () => {
  expect(findCardRowLabels(mountCard())).toEqual([t('name'), t('id'), t('description'), t('tags')])
})

it('shows the pool as it was at backup time, even when it changed since', () => {
  xoCollectionsMock.pools.value = [createPool({ id: 'pool-789' as FrontXoPool['id'], name_label: 'Current pool' })]

  const wrapper = mountCard(createPoolBackupArchive({}, { tags: ['prod'] }))

  expect(findCardLabelledValues(wrapper)).toEqual({
    [t('name')]: 'Archived pool',
    [t('id')]: 'pool-789',
    [t('description')]: 'Pool at backup time',
    [t('tags')]: 'prod',
  })
  expect(wrapper.findAllComponents(VtsTag).map(tag => tag.props('value'))).toEqual(['prod'])
})

describe('name', () => {
  it('links to the dashboard of the pool when it is still in XO', () => {
    xoCollectionsMock.pools.value = [createPool({ id: 'pool-789' as FrontXoPool['id'] })]

    expect(getCardRowLink(mountCard(), t('name')).attributes('href')).toBe('/pool/pool-789/dashboard')
  })

  it('has no link for a pool no longer in XO', () => {
    expect(mountCard().find('a').exists()).toBe(false)
  })
})
