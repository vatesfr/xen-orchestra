import { useXoTrafficRuleEditJob } from '@/modules/traffic-rules/jobs/xo-traffic-rule-edit.job.ts'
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

beforeEach(() => {
  xoCollectionsMock.reset()
  vmDeviceCollectionsMock.reset()
  taskUtilsMock.reset()

  xoCollectionsMock.networks.value = [NETWORK]
  vmDeviceCollectionsMock.vifs.value = [VIF]
})

function mountEditJob(rule: TrafficRule) {
  return mountComposable(() => useXoTrafficRuleEditJob(() => [rule], undefined)).wrapper.vm
}

describe('isRestricted', () => {
  it('is set for a user allowed to update the VIFs only, on a network rule', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vif', action: 'update:other_config' })]

    expect(mountEditJob(NETWORK_RULE).isRestricted).toBe(true)
  })

  it('is not set for a user with the privilege to update the network of a network rule', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'network', action: 'update:other_config' })]

    expect(mountEditJob(NETWORK_RULE).isRestricted).toBe(false)
  })

  it('is set for a user allowed to update the networks only, on a VIF rule', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'network', action: 'update:other_config' })]

    expect(mountEditJob(VIF_RULE).isRestricted).toBe(true)
  })

  it('is not set for a user with the privilege to update the VIF of a VIF rule', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'vif', action: 'update:other_config' })]

    expect(mountEditJob(VIF_RULE).isRestricted).toBe(false)
  })
})
