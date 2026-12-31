import BackupJobFormScopePreviewList, {
  type ScopePreviewItem,
} from '@/modules/backup-job/components/form/BackupJobFormScopePreviewList.vue'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { toVmQueryPreviewItem } from '@/modules/vm/utils/xo-vm-query-preview-item.util.ts'
import { createPool } from '@/test/create-pool.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import UiObjectLink from '@core/components/ui/object-link/UiObjectLink.vue'
import UiOverridden from '@core/components/ui/overridden/UiOverridden.vue'
import { mount } from '@vue/test-utils'

mockXoCollections('pool')

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [createPool({ id: 'pool-1' as FrontXoPool['id'], name_label: 'First pool' })]
})

function createItem(id: string, label: string, poolId?: string): ScopePreviewItem {
  return {
    ...toVmQueryPreviewItem(id as FrontXoVm['id'], label, 'Running'),
    poolId: poolId as FrontXoPool['id'] | undefined,
  }
}

function mountList(items: ScopePreviewItem[], addedIds?: string[]) {
  return mount(BackupJobFormScopePreviewList, {
    props: { items, addedIds },
    global: createGlobalTestConfig(),
  })
}

it('groups the VMs under the name of their pool, as text', () => {
  const wrapper = mountList([createItem('vm-1', 'Alpha', 'pool-1'), createItem('vm-2', 'Beta', 'pool-2')])

  expect(wrapper.findAll('.pool').map(pool => pool.text())).toEqual(['First pool', 'pool-2'])
  expect(wrapper.findAllComponents(UiObjectLink).map(link => link.text())).toEqual(['Alpha', 'Beta'])
})

it('lists the items without groups when one of them has no pool', () => {
  const wrapper = mountList([createItem('vm-1', 'Alpha', 'pool-1'), createItem('pool-2', 'Second pool')])

  expect(wrapper.find('.pool').exists()).toBe(false)
  expect(wrapper.findAllComponents(UiObjectLink).map(link => link.text())).toEqual(['Alpha', 'Second pool'])
})

it('marks the items added since the last save', () => {
  const wrapper = mountList([createItem('vm-1', 'Alpha', 'pool-1'), createItem('vm-2', 'Beta', 'pool-1')], ['vm-2'])

  const markers = wrapper.findAllComponents(UiOverridden)

  expect(markers.map(marker => marker.text())).toEqual([t('added')])
  expect(markers[0].element.parentElement?.textContent).toContain('Beta')
})
