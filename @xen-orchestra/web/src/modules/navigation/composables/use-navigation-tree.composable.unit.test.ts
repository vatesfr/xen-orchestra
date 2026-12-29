import { useNavigationTree } from '@/modules/navigation/composables/use-navigation-tree.composable.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createPool } from '@/test/create-pool.ts'
import { createVm } from '@/test/create-vm.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { isInTree } from '@core-test/is-in-tree.ts'
import { VM_POWER_STATE } from '@vates/types'

mockXoCollections('pool', 'host')

mockXoVmCollection()

mockXoServerCollection()

const pool = createPool()

const haltedVm = createVm({
  id: 'vm-halted' as FrontXoVm['id'],
  name_label: 'Halted VM',
  power_state: VM_POWER_STATE.HALTED,
  $pool: pool.id,
  $container: pool.id,
})

function mountNavigationTree() {
  const { wrapper } = mountComposable(() => useNavigationTree())

  return wrapper.vm
}

beforeEach(() => {
  vi.useFakeTimers()
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
  vmCollectionMock.reset()

  xoCollectionsMock.pools.value = [pool]
  vmCollectionMock.vms.value = [haltedVm]
})

afterEach(() => {
  vi.useRealTimers()
})

describe('treeItems', () => {
  it('shows an inactive VM only while it matches the search', async () => {
    const tree = mountNavigationTree()

    expect(isInTree(tree.treeItems, haltedVm)).toBe(false)

    tree.filter = haltedVm.name_label
    await vi.runAllTimersAsync()

    expect(isInTree(tree.treeItems, haltedVm)).toBe(true)

    tree.filter = ''
    await vi.runAllTimersAsync()

    expect(isInTree(tree.treeItems, haltedVm)).toBe(false)
  })
})
