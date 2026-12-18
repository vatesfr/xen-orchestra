import { invalidParameters } from 'xo-common/api-errors.js'

import xapiObjectToXo from '../xapi-object-to-xo.mjs'

const RFC_MINIMUM_MTU = 68 // see RFC 791

export function getBondModes() {
  return ['balance-slb', 'active-backup', 'lacp']
}

export async function create({ pool, name, description, pif, mtu = 1500, vlan = 0, nbd, insecureNbd }) {
  assertNbdParams({ nbd, insecureNbd })

  const network = await this.getXapi(pool).createNetwork({
    name,
    description,
    pifId: pif && this.getObject(pif, 'PIF')._xapiId,
    mtu: +mtu,
    vlan,
  })

  if (nbd) {
    await network.add_purpose('nbd')
  } else if (insecureNbd) {
    await network.add_purpose('insecure_nbd')
  }

  return xapiObjectToXo(network).id
}

create.params = {
  pool: { type: 'string' },
  name: { type: 'string' },
  nbd: { type: 'boolean', optional: true },
  insecureNbd: { type: 'boolean', optional: true, description: 'NBD in clear, only on a network dedicated to backups' },
  description: { type: 'string', minLength: 0, optional: true },
  pif: { type: 'string', optional: true },
  mtu: { type: 'integer', optional: true, minimum: RFC_MINIMUM_MTU },
  vlan: { type: 'integer', optional: true },
}

create.resolve = {
  pool: ['pool', 'pool', 'administrate'],
}

// =================================================================

export async function createBonded({ pool, name, description, pifs, mtu = 1500, bondMode }) {
  return this.getXapi(pool).createBondedNetwork({
    name,
    description,
    pifIds: pifs.map(pif => this.getObject(pif, 'PIF')._xapiId),
    mtu: +mtu,
    bondMode,
  })
}

createBonded.params = {
  pool: { type: 'string' },
  name: { type: 'string' },
  description: { type: 'string', minLength: 0, optional: true },
  pifs: {
    type: 'array',
    items: {
      type: 'string',
    },
  },
  mtu: { type: 'integer', optional: true, minimum: RFC_MINIMUM_MTU },
  bondMode: { enum: getBondModes() },
}

createBonded.resolve = {
  pool: ['pool', 'pool', 'administrate'],
}
createBonded.description = 'Create a bonded network. bondMode can be balance-slb, active-backup or lacp'

// ===================================================================

export async function set({
  network,
  automatic,
  defaultIsLocked,
  mtu,
  name_description,
  name_label,
  nbd,
  insecureNbd,
}) {
  await this.getXapi(network).network_edit(network._xapiRef, {
    automatic,
    defaultIsLocked,
    insecureNbd,
    MTU: mtu,
    name_description,
    name_label,
    nbd,
  })
}

function assertNbdParams({ nbd, insecureNbd }) {
  if (nbd && insecureNbd) {
    throw invalidParameters('nbd and insecureNbd are mutually exclusive')
  }
}

set.params = {
  automatic: {
    type: 'boolean',
    optional: true,
  },
  defaultIsLocked: {
    type: 'boolean',
    optional: true,
  },
  id: {
    type: 'string',
  },
  mtu: {
    type: 'integer',
    minimum: RFC_MINIMUM_MTU,
    optional: true,
  },
  name_description: {
    type: 'string',
    minLength: 0,
    optional: true,
  },
  name_label: {
    type: 'string',
    optional: true,
  },
  nbd: {
    type: 'boolean',
    optional: true,
  },
  insecureNbd: {
    type: 'boolean',
    optional: true,
    description: 'NBD in clear, only on a network dedicated to backups',
  },
}

set.resolve = {
  network: ['id', 'network', 'administrate'],
}

// =================================================================

async function delete_({ network }) {
  return this.getXapi(network).deleteNetwork(network._xapiId)
}
export { delete_ as delete }

delete_.params = {
  id: { type: 'string' },
}

delete_.resolve = {
  network: ['id', 'network', 'administrate'],
}
