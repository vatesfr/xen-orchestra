import { useXoTrafficRuleDeleteJob } from '@/modules/traffic-rules/jobs/xo-traffic-rule-delete.job.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createTrafficRule } from '@/test/create-traffic-rule.ts'
import { createVif } from '@/test/create-vif.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import { mockXoVmDeviceCollections, vmDeviceCollectionsMock } from '@/test/mock-xo-vm-device-collections.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { TrafficRule } from '@vates/types'

mockXoCollections('network')

mockXoVmDeviceCollections('vif')

mockXoTaskUtils()

const NETWORK = createNetwork()

const VIF = createVif({ $network: NETWORK.id })

const NETWORK_RULE = createTrafficRule({ sourceId: NETWORK.id, networkId: NETWORK.id })

const VIF_RULE = createTrafficRule({ id: `VIF:${VIF.id}:0`, type: 'VIF', sourceId: VIF.id, networkId: NETWORK.id })

const networkPrivilege = createPrivilege({
  resource: 'network',
  action: 'update:other_config',
  selector: `id:${NETWORK.id}`,
})

const vifPrivilege = createPrivilege({ resource: 'vif', action: 'update:other_config', selector: `id:${VIF.id}` })

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  taskUtilsMock.reset()

  xoCollectionsMock.networks.value = [NETWORK]
  vmDeviceCollectionsMock.vifs.value = [VIF]
})

function mountDeleteJob(rules: TrafficRule[]) {
  return mountComposable(() => useXoTrafficRuleDeleteJob(() => rules)).wrapper.vm
}

describe('isRestricted', () => {
  it('is set for a user without the privilege to update the network of a network rule', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [vifPrivilege]

    const job = mountDeleteJob([NETWORK_RULE])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to update the network of a network rule', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [networkPrivilege]

    const job = mountDeleteJob([NETWORK_RULE])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set for a user without the privilege to update the VIF of a VIF rule', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [networkPrivilege]

    const job = mountDeleteJob([VIF_RULE])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a user with the privilege to update the VIF of a VIF rule', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [vifPrivilege]

    const job = mountDeleteJob([VIF_RULE])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is set as soon as the user is not allowed on the target of one of the rules', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [networkPrivilege]

    const job = mountDeleteJob([NETWORK_RULE, VIF_RULE])

    expect(job.isRestricted).toBe(true)
    expect(job.canRun).toBe(false)
  })

  it('is not set for a target the collections do not hold yet', () => {
    currentUserMock.setAdmin(false)
    xoCollectionsMock.networks.value = []
    vmDeviceCollectionsMock.vifs.value = []

    const job = mountDeleteJob([NETWORK_RULE, VIF_RULE])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(true)
  })

  it('is not set without any rule to delete', () => {
    currentUserMock.setAdmin(false)

    const job = mountDeleteJob([])

    expect(job.isRestricted).toBe(false)
    expect(job.canRun).toBe(false)
  })
})
