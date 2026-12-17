import { decorateObject } from '@vates/decorate-with'
import { createLogger } from '@xen-orchestra/log'
import { defer as deferrable } from 'golike-defer'
import { invalidParameters } from 'xo-common/api-errors.js'

import { makeEditObject } from '../utils.mjs'

const log = createLogger('xo:xapi:networking')

// a rollback that fails must not replace the error it is undoing: the caller gets the original one
//
// the network id is logged too, so an operator can tell which network was left half-edited
function restore(networkId, what, rollback) {
  return async () => {
    try {
      await rollback()
    } catch (error) {
      log.warn(`could not restore ${what} after a failed network edit`, { error, networkId })
    }
  }
}

// nbd and insecure_nbd are incompatible purposes: the other one must be removed before adding one
//
// a false or missing param only touches its own purpose, so that a client unaware of insecureNbd
// sending nbd: false (e.g. the Terraform provider on each update) does not disable the insecure NBD
//
// a purpose is restored on failure only if this call changed it: removing one that was absent, or
// adding one that was already there, has nothing to undo
async function setNbdPurposes($defer, networkId, network, { nbd, insecureNbd }) {
  const purposesBefore = network.purpose
  const purposesToRemove = new Set()
  let purposeToAdd

  if (nbd === true) {
    purposesToRemove.add('insecure_nbd')
    purposeToAdd = 'nbd'
  } else if (nbd === false) {
    purposesToRemove.add('nbd')
  }

  if (insecureNbd === true) {
    purposesToRemove.add('nbd')
    purposeToAdd = 'insecure_nbd'
  } else if (insecureNbd === false) {
    purposesToRemove.add('insecure_nbd')
  }

  for (const purpose of purposesToRemove) {
    await network.remove_purpose(purpose)
    if (purposesBefore.includes(purpose)) {
      $defer.onFailure(restore(networkId, `the ${purpose} purpose`, () => network.add_purpose(purpose)))
    }
  }
  if (purposeToAdd !== undefined) {
    await network.add_purpose(purposeToAdd)
    if (!purposesBefore.includes(purposeToAdd)) {
      $defer.onFailure(restore(networkId, `the ${purposeToAdd} purpose`, () => network.remove_purpose(purposeToAdd)))
    }
  }
}

const methods = {
  async _connectVif(vif) {
    await this.callAsync('VIF.plug', vif.$ref)
  },
  async connectVif(vifId) {
    await this._connectVif(this.getObject(vifId))
  },
  async _deleteVif(vif) {
    await this.callAsync('VIF.destroy', vif.$ref)
  },
  async deleteVif(vifId) {
    const vif = this.getObject(vifId)
    if (vif.currently_attached) {
      await this._disconnectVif(vif)
    }
    await this._deleteVif(vif)
  },
  async _disconnectVif(vif) {
    await this.callAsync('VIF.unplug_force', vif.$ref)
  },
  async disconnectVif(vifId) {
    await this._disconnectVif(this.getObject(vifId))
  },
  editVif: makeEditObject({
    ipv4Allowed: {
      get: true,
      set: [
        'ipv4Allowed',
        function (value, vif) {
          if (value.length !== 0 && vif.locking_mode !== 'locked') {
            return vif.set_locking_mode('locked')
          }
        },
      ],
    },
    ipv6Allowed: {
      get: true,
      set: [
        'ipv6Allowed',
        function (value, vif) {
          if (value.length !== 0 && vif.locking_mode !== 'locked') {
            return vif.set_locking_mode('locked')
          }
        },
      ],
    },
    lockingMode: {
      set: (value, vif) => vif.set_locking_mode(value),
    },

    // in kB/s
    rateLimit: {
      get: vif => {
        if (vif.qos_algorithm_type === 'ratelimit') {
          const { kbps } = vif.qos_algorithm_params
          if (kbps !== undefined) {
            return +kbps
          }
        }

        // null is value used to remove the existing value
        //
        // we need to match this, to allow avoiding the `set` if the value is
        // already missing.
        return null
      },
      set: (value, vif) =>
        Promise.all([
          vif.set_qos_algorithm_type(value === null ? '' : 'ratelimit'),
          vif.update_qos_algorithm_params('kbps', value === null ? null : String(value)),
        ]),
    },

    trunks: true,

    txChecksumming: {
      set: (value, vif) => vif.update_other_config('ethtool-tx', value === null ? null : String(value)),
    },
  }),

  // shared by JSON-RPC network.set and the REST API's PATCH /networks/{id}, so that the NBD rules
  // are written once
  //
  // the props are named after XoNetwork's fields, which the REST API exposes
  //
  // the writes run one after the other, each one that succeeds registering its own rollback: a
  // failure on a later field restores the earlier ones, so a PATCH never leaves the network half
  // edited, and the caller gets the original error once the rollbacks are done. MTU comes last
  // because changing it replugs every PIF and VIF; its rollback replugs them a second time
  async editNetwork(
    $defer,
    networkId,
    { automatic, defaultIsLocked, insecureNbd, MTU, name_description: nameDescription, name_label: nameLabel, nbd }
  ) {
    if (nbd && insecureNbd) {
      throw invalidParameters('nbd and insecureNbd are mutually exclusive')
    }

    const network = this.getObject(networkId)

    if (automatic !== undefined) {
      const previous = network.other_config.automatic
      await network.update_other_config('automatic', automatic ? 'true' : null)
      $defer.onFailure(
        restore(networkId, 'the automatic flag', () => network.update_other_config('automatic', previous ?? null))
      )
    }
    if (defaultIsLocked !== undefined) {
      const previous = network.default_locking_mode
      await network.set_default_locking_mode(defaultIsLocked ? 'disabled' : 'unlocked')
      $defer.onFailure(restore(networkId, 'the default locking mode', () => network.set_default_locking_mode(previous)))
    }
    if (nameDescription !== undefined) {
      const previous = network.name_description
      await network.set_name_description(nameDescription)
      $defer.onFailure(restore(networkId, 'the description', () => network.set_name_description(previous)))
    }
    if (nameLabel !== undefined) {
      const previous = network.name_label
      await network.set_name_label(nameLabel)
      $defer.onFailure(restore(networkId, 'the name', () => network.set_name_label(previous)))
    }
    if (nbd !== undefined || insecureNbd !== undefined) {
      await setNbdPurposes($defer, networkId, network, { nbd, insecureNbd })
    }

    // $setMtu unplugs and replugs every PIF and VIF, even for an unchanged MTU: clients resending
    // their whole state on each update (Terraform) must not interrupt traffic
    if (MTU !== undefined && MTU !== +network.MTU) {
      const previous = +network.MTU
      // registered before the write: $setMtu is set_MTU then the PIF and VIF replugs, so it can fail
      // after the MTU has changed, and that case must still be rolled back
      $defer.onFailure(restore(networkId, 'the MTU', () => network.$setMtu(previous)))
      await network.$setMtu(MTU)
    }
  },
}

export default decorateObject(methods, {
  editNetwork: deferrable,
})
