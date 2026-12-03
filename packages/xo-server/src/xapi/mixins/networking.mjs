import { invalidParameters } from 'xo-common/api-errors.js'

import { makeEditObject } from '../utils.mjs'

// nbd and insecure_nbd are incompatible purposes: the other one must be removed before adding one
//
// a false or missing param only touches its own purpose, so that a client unaware of insecureNbd
// sending nbd: false (e.g. the Terraform provider on each update) does not disable the insecure NBD
async function setNbdPurposes(network, { nbd, insecureNbd }) {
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
  }
  if (purposeToAdd !== undefined) {
    await network.add_purpose(purposeToAdd)
  }
}

export default {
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

    txChecksumming: {
      set: (value, vif) => vif.update_other_config('ethtool-tx', value === null ? null : String(value)),
    },
  }),

  // shared by JSON-RPC network.set and the REST API's PATCH /networks/{id}, so that the NBD rules
  // are written once
  //
  // the props are named after XoNetwork's fields, which the REST API exposes
  async editNetwork(
    networkId,
    { automatic, defaultIsLocked, insecureNbd, MTU, name_description: nameDescription, name_label: nameLabel, nbd }
  ) {
    if (nbd && insecureNbd) {
      throw invalidParameters('nbd and insecureNbd are mutually exclusive')
    }

    const network = this.getObject(networkId)

    await Promise.all([
      automatic !== undefined && network.update_other_config('automatic', automatic ? 'true' : null),
      defaultIsLocked !== undefined && network.set_default_locking_mode(defaultIsLocked ? 'disabled' : 'unlocked'),
      // $setMtu unplugs and replugs every PIF and VIF, even for an unchanged MTU: clients resending
      // their whole state on each update (Terraform) must not interrupt traffic
      MTU !== undefined && MTU !== +network.MTU && network.$setMtu(MTU),
      nameDescription !== undefined && network.set_name_description(nameDescription),
      nameLabel !== undefined && network.set_name_label(nameLabel),
      (nbd !== undefined || insecureNbd !== undefined) && setNbdPurposes(network, { nbd, insecureNbd }),
    ])
  },
}
