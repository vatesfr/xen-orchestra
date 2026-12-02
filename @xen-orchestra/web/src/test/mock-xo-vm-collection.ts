import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { extractVmHostId } from '@/modules/vm/utils/xo-vm.util.ts'
import { defineCollectionMock } from '@/test/define-collection-mock.ts'
import { findById } from '@/test/find-by-id.ts'
import { computedGroupBy } from '@/test/group-by.ts'
import { xoCollectionsMock } from '@/test/mock-xo-collections.ts'

// As in the real collection, a VM is on the host of its `$container`, read from the hosts of `mock-xo-collections.ts`
export const { state: vmCollectionMock, mock: mockXoVmCollection } = defineCollectionMock(
  () => import('@/modules/vm/remote-resources/use-xo-vm-collection.ts'),
  'useXoVmCollection',
  {
    singular: 'Vm',
    plural: 'Vms',
    state: () => ({ vms: [] as FrontXoVm[], areVmsReady: true, hasVmFetchError: false }),
    extra: ({ vms }) => ({
      vmsByPool: computedGroupBy(vms, vm => vm.$pool),
      vmsByHost: computedGroupBy(
        vms,
        vm => vm.$container as FrontXoHost['id'],
        vm => extractVmHostId(vm) !== undefined
      ),
      getVmHost: (vm: FrontXoVm) => findById(xoCollectionsMock.hosts.value, extractVmHostId(vm)),
    }),
  }
)
