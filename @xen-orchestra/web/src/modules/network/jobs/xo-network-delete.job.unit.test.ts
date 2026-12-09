import { useXoNetworkDeleteJob } from '@/modules/network/jobs/xo-network-delete.job.ts'
import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { createNetwork, INTERNAL_NETWORK, PHYSICAL_NETWORK } from '@/test/create-network.ts'
import { createPif } from '@/test/create-pif.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'

mockXoCollections('pif')

mockXoVmDeviceCollections('vif')

const OTHER_INTERNAL_NETWORK = createNetwork({ id: 'network-2' as FrontXoNetwork['id'] })

function mountDeleteJob(networks: FrontXoNetwork[] = [INTERNAL_NETWORK]) {
  return mountComposable(() => useXoNetworkDeleteJob(() => networks)).wrapper.vm
}

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
})

describe('isRestricted', () => {
  it('is set for a user without the privilege to delete the network', () => {
    currentUserMock.setAdmin(false)

    const job = mountDeleteJob()

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to delete the network', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'network', action: 'delete' })]

    const job = mountDeleteJob()

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set as soon as the user is not allowed to delete one of the networks', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'network', action: 'delete', selector: `id:${INTERNAL_NETWORK.id}` }),
    ]

    const job = mountDeleteJob([INTERNAL_NETWORK, OTHER_INTERNAL_NETWORK])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a network that cannot be deleted while a physical PIF is connected to it', () => {
    currentUserMock.setAdmin(false)
    xoCollectionsMock.pifs.value = [createPif({ $network: PHYSICAL_NETWORK.id })]

    const job = mountDeleteJob([PHYSICAL_NETWORK])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
