import RestorePoolBackupArchiveDrawer from '@/modules/backup-archive/components/drawer/RestorePoolBackupArchiveDrawer.vue'
import type { useXoBackupRepositoryCollection } from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createPool } from '@/test/create-pool.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { cancelDrawer, submitDrawer } from '@/test/drawer.ts'
import { getInputWrapper } from '@/test/find-input-labels.ts'
import { findRestrictedOptionLabels } from '@/test/find-restricted-option-labels.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { findSelectOptionLabels, openSelect, pickSelectOption } from '@core-test/select.ts'
import { flushPromises } from '@vue/test-utils'
import { computed } from 'vue'

mockXoCollections('pool')

mockModule(import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'), () => ({
  useXoBackupRepositoryCollection: (() => ({
    useGetBackupRepositoryById: () => computed(() => undefined),
  })) as unknown as typeof useXoBackupRepositoryCollection,
}))

const archivedPool = createPool({ id: 'pool-789' as FrontXoPool['id'], name_label: 'Production' })

const newPool = createPool({ id: 'pool-new' as FrontXoPool['id'], name_label: 'New pool' })

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [archivedPool, newPool]
})

async function mountDrawer() {
  const wrapper = mountWithProps(RestorePoolBackupArchiveDrawer, { backupArchive: createPoolBackupArchive() })
  await flushPromises()

  return wrapper
}

it('offers every pool, including the one of the backup archive', async () => {
  const wrapper = await mountDrawer()

  await openSelect(getInputWrapper(wrapper, t('destination-pool')))

  expect(findSelectOptionLabels(wrapper)).toEqual([archivedPool.name_label, newPool.name_label])
})

it('restricts the pools the user is not allowed to restore metadata on', async () => {
  currentUserMock.logInUser([
    createPrivilege({ resource: 'pool', action: 'restore-metadata', selector: `id:${newPool.id}` }),
  ])
  const wrapper = await mountDrawer()

  await openSelect(getInputWrapper(wrapper, t('destination-pool')))

  expect(findRestrictedOptionLabels(wrapper)).toEqual([expect.stringContaining(archivedPool.name_label)])
})

describe('confirm', () => {
  it('does not default to the pool of the backup archive, and tells the pool is missing', async () => {
    const wrapper = await mountDrawer()

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(getInputWrapper(wrapper, t('destination-pool')).props('message')).toHaveLength(1)
  })

  it('confirms with the destination pool', async () => {
    const wrapper = await mountDrawer()
    await openSelect(getInputWrapper(wrapper, t('destination-pool')))
    await pickSelectOption(wrapper, newPool.name_label)

    await submitDrawer(wrapper)

    expect(wrapper.emitted('confirm')).toEqual([[newPool.id]])
  })
})

it('cancels from the cancel button', async () => {
  const wrapper = await mountDrawer()

  await cancelDrawer(wrapper)

  expect(wrapper.emitted('cancel')).toHaveLength(1)
})
