import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useSrEnhancedData } from '@/modules/storage-repository/composables/use-sr-enhanced-data.composable.ts'
import { createPool } from '@/test/create-pool.ts'
import { createSr } from '@/test/create-sr.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'

mockXoCollections('pool')

beforeEach(() => {
  xoCollectionsMock.reset()
})

const POOL_ID = 'pool-1' as FrontXoPool['id']

describe('filterableSrs', () => {
  it('adds the name of the pool of the SR', () => {
    xoCollectionsMock.pools.value = [createPool({ id: POOL_ID, name_label: 'Main pool' })]

    const sr = createSr({ $pool: POOL_ID })

    expect(mountComposable(() => useSrEnhancedData([sr])).wrapper.vm.filterableSrs).toEqual([
      { ...sr, poolName: 'Main pool' },
    ])
  })

  it('has an empty pool name when the pool is unknown', () => {
    expect(mountComposable(() => useSrEnhancedData([createSr()])).wrapper.vm.filterableSrs[0].poolName).toBe('')
  })
})
