import { assertUnicastMacAddress } from '@xen-orchestra/xapi'
import { ignoreErrors } from 'promise-toolbox'

import { diffItems } from '../utils.mjs'

// ===================================================================

export function getLockingModeValues() {
  return ['disabled', 'locked', 'network_default', 'unlocked']
}

// -------------------------------------------------------------------

// TODO: move into vm and rename to removeInterface
async function delete_({ vif }) {
  this.allocIpAddresses(vif.id, null, vif.allowedIpv4Addresses.concat(vif.allowedIpv6Addresses))::ignoreErrors()

  await this.getXapi(vif).deleteVif(vif._xapiId)
}
export { delete_ as delete }

delete_.params = {
  id: { type: 'string' },
}

delete_.resolve = {
  vif: ['id', 'VIF', 'administrate'],
}

// -------------------------------------------------------------------

// TODO: move into vm and rename to disconnectInterface
export async function disconnect({ vif }) {
  // TODO: check if VIF is attached before
  await this.getXapi(vif).disconnectVif(vif._xapiId)
}

disconnect.params = {
  id: { type: 'string' },
}

disconnect.resolve = {
  vif: ['id', 'VIF', 'operate'],
}

// -------------------------------------------------------------------
// TODO: move into vm and rename to connectInterface
export async function connect({ vif }) {
  // TODO: check if VIF is attached before
  await this.getXapi(vif).connectVif(vif._xapiId)
}

connect.params = {
  id: { type: 'string' },
}

connect.resolve = {
  vif: ['id', 'VIF', 'operate'],
}

// -------------------------------------------------------------------

export async function set({
  vif,

  allowedIpv4Addresses,
  allowedIpv6Addresses,
  lockingMode,
  mac,
  network,
  rateLimit,
  resourceSet,
  txChecksumming,
}) {
  // validated before the network change, so that an invalid MAC address does not leave the VIF half updated
  if (mac !== undefined) {
    assertUnicastMacAddress(mac)
  }

  const isNetworkChanged = network !== undefined && network.id !== vif.$network

  if (lockingMode !== undefined) {
    await this.checkPermissions([[network?.id ?? vif.$network, 'operate']])
  }

  if (isNetworkChanged || mac !== undefined) {
    const networkId = network?.id
    if (mac !== undefined && this.apiContext.permission !== 'admin') {
      await this.checkPermissions([[networkId ?? vif.$network, 'administrate']])
    }
    if (networkId !== undefined && this.apiContext.permission !== 'admin') {
      if (resourceSet !== undefined) {
        await this.checkResourceSetConstraints(resourceSet, this.apiContext.user.id, [networkId])
      } else {
        await this.checkPermissions([[networkId, 'operate']])
      }
    }
  }

  const props = {
    ipv4Allowed: allowedIpv4Addresses,
    ipv6Allowed: allowedIpv6Addresses,
    lockingMode,
    rateLimit,
    txChecksumming,
  }

  if (isNetworkChanged) {
    await this.moveVifToNetwork(vif.id, network, props)
  } else {
    const oldIpAddresses = vif.allowedIpv4Addresses.concat(vif.allowedIpv6Addresses)
    const newIpAddresses = (allowedIpv4Addresses ?? vif.allowedIpv4Addresses).concat(
      allowedIpv6Addresses ?? vif.allowedIpv6Addresses
    )
    const [addAddresses, removeAddresses] = diffItems(newIpAddresses, oldIpAddresses)
    await this.allocIpAddresses(vif.id, addAddresses, removeAddresses)

    await this.getXapi(vif).editVif(vif._xapiId, props)
  }

  if (mac === undefined) {
    return vif.id
  }

  await this.getXapi(vif).barrier(vif._xapiRef)
  return this.changeVifMac(vif.id, mac)
}

set.description = 'Change properties of a VIF, its identifier is returned because it might change during the update'

set.params = {
  id: { type: 'string' },
  network: { type: 'string', optional: true },
  mac: { type: 'string', optional: true },
  allowedIpv4Addresses: {
    type: 'array',
    items: {
      type: 'string',
    },
    optional: true,
  },
  allowedIpv6Addresses: {
    type: 'array',
    items: {
      type: 'string',
    },
    optional: true,
  },
  attached: {
    description: 'deprecated: ignored, the VIF keeps its current state',
    type: 'boolean',
    optional: true,
  },
  lockingMode: { type: 'string', optional: true },
  rateLimit: {
    description: 'in kilobytes per seconds',
    optional: true,
    type: ['number', 'null'],
  },
  resourceSet: { type: 'string', optional: true },
  txChecksumming: {
    type: 'boolean',
    optional: true,
  },
}

set.resolve = {
  vif: ['id', 'VIF', 'operate'],
  network: ['network', 'network', false],
}
