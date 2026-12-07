import pick from 'lodash/pick.js'
import { isVlanNetwork } from '@xen-orchestra/xapi'
import { Task } from '@vates/task'

import { DROPPED_TRUNKS } from './_otherConfig.mjs'

// Why the target can't restrict a VIF to some VLANs, or undefined when it can
function whyTrunksAreDropped(xapi, network) {
  // VIF_create refuses trunks on a pool without VLAN filtering (xapi < 26.1.16)
  if (!xapi.hasMethod('VIF.set_trunks')) {
    return 'the target pool has none'
  }
  if (isVlanNetwork(network)) {
    return 'the target network has a VLAN'
  }
}

// Creates a VIF of a restored or replicated VM. A VIF whose VLAN filtering can't be honoured is created without it
// (the VM is restored anyway): the task log says so, and the VIF's other_config keeps the VLANs it lost
export async function createVif({ xapi, vif, network, vmRef, newMacAddresses }) {
  let { trunks, other_config } = vif

  const dropReason = trunks?.length > 0 ? whyTrunksAreDropped(xapi, network) : undefined
  if (dropReason !== undefined) {
    Task.warning(`VLAN filtering dropped: ${dropReason}`, {
      network: pick(network, 'uuid', 'name_label'),
      vif: pick(vif, 'device', 'trunks'),
    })
    trunks = undefined
    other_config = { ...other_config, [DROPPED_TRUNKS]: JSON.stringify(vif.trunks) }
  }

  // without a MAC, XAPI generates a new one
  const MAC = newMacAddresses ? undefined : vif.MAC

  return xapi.VIF_create({ ...vif, network: network.$ref, other_config, trunks, VM: vmRef }, { MAC })
}
