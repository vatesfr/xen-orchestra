import { asyncEach } from '@vates/async-each'
import { decorateClass } from '@vates/decorate-with'
import { createLogger } from '@xen-orchestra/log'
import { defer } from 'golike-defer'
import { invalidParameters } from 'xo-common/api-errors.js'

const { warn } = createLogger('xo:xapi:network')

async function asyncFilter(arr, predicate) {
  const results = await Promise.all(arr.map(predicate))

  return arr.filter((_v, index) => results[index])
}

// a rollback that fails must not replace the error it is undoing: the caller gets the original one
//
// the network ref is logged too, so an operator can tell which network was left half-edited
function restore(networkRef, what, rollback) {
  return async () => {
    try {
      await rollback()
    } catch (error) {
      warn(`could not restore ${what} after a failed network edit`, { error, networkRef })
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
async function setNbdPurposes($defer, networkRef, network, { nbd, insecureNbd }) {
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
      $defer.onFailure(restore(networkRef, `the ${purpose} purpose`, () => network.add_purpose(purpose)))
    }
  }
  if (purposeToAdd !== undefined) {
    await network.add_purpose(purposeToAdd)
    if (!purposesBefore.includes(purposeToAdd)) {
      $defer.onFailure(restore(networkRef, `the ${purposeToAdd} purpose`, () => network.remove_purpose(purposeToAdd)))
    }
  }
}

export default class Network {
  // shared by JSON-RPC network.set and the REST API's PATCH /networks/{id}, so that the NBD rules
  // are written once
  //
  // the props are named after XoNetwork's fields, which the REST API exposes
  //
  // the writes run one after the other, each one that succeeds registering its own rollback: a
  // failure on a later field restores the earlier ones, so a PATCH never leaves the network half
  // edited, and the caller gets the original error once the rollbacks are done. MTU comes last
  // because changing it replugs every PIF and VIF; its rollback replugs them a second time
  async edit(
    $defer,
    ref,
    { automatic, defaultIsLocked, insecureNbd, MTU, name_description: nameDescription, name_label: nameLabel, nbd }
  ) {
    if (nbd && insecureNbd) {
      throw invalidParameters('nbd and insecureNbd are mutually exclusive')
    }

    const network = await this.getRecord('network', ref)

    if (automatic !== undefined) {
      const previous = network.other_config.automatic
      await network.update_other_config('automatic', automatic ? 'true' : null)
      $defer.onFailure(
        restore(ref, 'the automatic flag', () => network.update_other_config('automatic', previous ?? null))
      )
    }
    if (defaultIsLocked !== undefined) {
      const previous = network.default_locking_mode
      await network.set_default_locking_mode(defaultIsLocked ? 'disabled' : 'unlocked')
      $defer.onFailure(restore(ref, 'the default locking mode', () => network.set_default_locking_mode(previous)))
    }
    if (nameDescription !== undefined) {
      const previous = network.name_description
      await network.set_name_description(nameDescription)
      $defer.onFailure(restore(ref, 'the description', () => network.set_name_description(previous)))
    }
    if (nameLabel !== undefined) {
      const previous = network.name_label
      await network.set_name_label(nameLabel)
      $defer.onFailure(restore(ref, 'the name', () => network.set_name_label(previous)))
    }
    if (nbd !== undefined || insecureNbd !== undefined) {
      await setNbdPurposes($defer, ref, network, { nbd, insecureNbd })
    }

    // $setMtu unplugs and replugs every PIF and VIF, even for an unchanged MTU: clients resending
    // their whole state on each update (Terraform) must not interrupt traffic
    if (MTU !== undefined && MTU !== +network.MTU) {
      const previous = +network.MTU
      // registered before the write: $setMtu is set_MTU then the PIF and VIF replugs, so it can fail
      // after the MTU has changed, and that case must still be rolled back
      $defer.onFailure(restore(ref, 'the MTU', () => network.$setMtu(previous)))
      await network.$setMtu(MTU)
    }
  }

  async setMtu(ref, mtu) {
    const network = await this.getRecord('network', ref)
    await network.set_MTU(mtu)

    // Update PIFs and VIFs MTU, see:
    // - https://github.com/xenserver/xenadmin/blob/b210cd2c2d8547f5bb48b49d71f17429c7d65e44/XenAdmin/SettingsPanels/EditNetworkPage.cs#L575
    // - https://github.com/xenserver/xenadmin/blob/b210cd2c2d8547f5bb48b49d71f17429c7d65e44/XenAdmin/SettingsPanels/EditNetworkPage.cs#L625-L628
    // - https://github.com/xenserver/xenadmin/blob/b210cd2c2d8547f5bb48b49d71f17429c7d65e44/XenModel/Actions/Network/UnplugPlugNetworkAction.cs#L81-L153

    // The MTU will not be updated for VIFs of paused VM, but we can't unplug/replug VIF on a paused VM
    const pluggedPifs = await asyncFilter(network.PIFs, async pif => {
      try {
        return await this.getField('PIF', pif, 'currently_attached')
      } catch (error) {
        warn(error)
        return false
      }
    })

    const pluggedVifs = await asyncFilter(network.VIFs, async vif => {
      try {
        const attached = await this.getField('VIF', vif, 'currently_attached')
        if (attached) {
          const VM = await this.getField('VIF', vif, 'VM')
          return (await this.getField('VM', VM, 'power_state')) === 'Running'
        }
        return false
      } catch (error) {
        warn(error)
        return false
      }
    })

    let errorOccurred = false

    for (const { method, networkInterfaces } of [
      {
        method: 'VIF.unplug',
        networkInterfaces: pluggedVifs,
      },
      {
        method: 'PIF.unplug',
        networkInterfaces: pluggedPifs,
      }, // unplugging PIFs may be unnecessary
      {
        method: 'PIF.plug',
        networkInterfaces: pluggedPifs,
      },
      {
        method: 'VIF.plug',
        networkInterfaces: pluggedVifs,
      },
    ]) {
      try {
        await asyncEach(networkInterfaces, networkInterface => this.callAsync(method, networkInterface), {
          stopOnError: false,
        })
      } catch (error) {
        // report an error occurred, but continue the re-plugging process
        errorOccurred = true
        warn(error)
      }
    }

    if (errorOccurred) {
      throw new Error('Some network interfaces could not be updated.')
    }
  }
}

decorateClass(Network, { edit: defer })
