import pick from 'lodash/pick.js'
import { invalidParameters } from 'xo-common/api-errors.js'
import { isVlanNetwork } from '@xen-orchestra/xapi'
import { Task } from '@vates/task'

import { DROPPED_TRUNKS } from './_otherConfig.mjs'

// Creates a VIF of a restored or replicated VM. A VIF whose VLAN filtering can't be honoured is created without it
// (the VM is restored anyway): the task log says so, and the VIF's other_config keeps the VLANs it lost
export async function createVif({ xapi, vif, network, vmRef, newMacAddresses }) {
  // without a MAC, XAPI generates a new one
  const MAC = newMacAddresses ? undefined : vif.MAC
  const create = ({ trunks, other_config }) =>
    xapi.VIF_create({ ...vif, network: network.$ref, other_config, trunks, VM: vmRef }, { MAC })

  const createWithoutTrunks = reason => {
    Task.warning(`VLAN filtering dropped: ${reason}`, {
      network: pick(network, 'uuid', 'name_label'),
      vif: pick(vif, 'device', 'trunks'),
    })
    return create({ other_config: { ...vif.other_config, [DROPPED_TRUNKS]: JSON.stringify(vif.trunks) } })
  }

  if (!(vif.trunks?.length > 0)) {
    return create(vif)
  }
  if (isVlanNetwork(network)) {
    return createWithoutTrunks('the target network has a VLAN')
  }

  // only the call tells whether the pool has VLAN filtering (xapi >= 26.1.16): VIF_create refuses the trunks otherwise
  try {
    return await create(vif)
  } catch (error) {
    if (!invalidParameters.is(error, { errors: [{ field: 'trunks' }] })) {
      throw error
    }
    return createWithoutTrunks('the target pool has none')
  }
}
