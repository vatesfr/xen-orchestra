import pick from 'lodash/pick.js'
import { isVlanNetwork } from '@xen-orchestra/xapi'
import { Task } from '@vates/task'

import { DROPPED_TRUNKS } from './_otherConfig.mjs'

// Creates a VIF of a restored or replicated VM. A VIF whose VLAN filtering can't be honoured is created without it
// (the VM is restored anyway) and the task log says so
export async function createVif({ xapi, vif, network, vmRef, newMacAddresses }) {
  let { trunks } = vif
  if (trunks !== undefined && trunks.length !== 0) {
    // VIF_create refuses trunks on a pool without VLAN filtering (xapi < 26.1.16)
    if (!xapi.hasMethod('VIF.set_trunks')) {
      Task.warning('VLAN filtering dropped: the target pool has none', { vif: pick(vif, 'device', 'trunks') })
      trunks = undefined
    } else if (isVlanNetwork(network)) {
      Task.warning('VLAN filtering dropped: the target network has a VLAN', {
        network: pick(network, 'uuid', 'name_label'),
        vif: pick(vif, 'device', 'trunks'),
      })
      trunks = undefined
    }
  }

  return xapi.VIF_create(
    {
      ...vif,
      network: network.$ref,
      trunks,
      other_config:
        trunks === undefined && vif.trunks?.length > 0
          ? { ...vif.other_config, [DROPPED_TRUNKS]: JSON.stringify(vif.trunks) }
          : vif.other_config,
      VM: vmRef,
    },
    {
      MAC: newMacAddresses ? undefined : vif.MAC,
    }
  )
}
