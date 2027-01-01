import { VIF_LOCKING_MODE } from '@vates/types'
import { createLogger } from '@xen-orchestra/log'
import { assertUnicastMacAddress } from '@xen-orchestra/xapi'

import { isVmRunning } from '../xapi/utils.mjs'

/** @typedef {import('@vates/types').EditVifProps} EditVifProps */
/** @typedef {import('@vates/types').XoNetwork} XoNetwork */
/** @typedef {import('@vates/types').XoVif} XoVif */

const log = createLogger('xo:xo-mixins:vifs')

const getAllowedIpAddresses = vif => vif.allowedIpv4Addresses.concat(vif.allowedIpv6Addresses)

export default class Vifs {
  #app

  constructor(app) {
    this.#app = app
  }

  /**
   * The VIF has already been changed: failing to book its IP addresses must not fail the operation,
   * so the error is logged with what is needed to fix the IP pools manually.
   *
   * `force` must only be used for IP addresses that the VIF already had, see `IpPools#allocIpAddresses`
   */
  async #allocIpAddressesOrLog(vifId, ipAddresses, context, force) {
    try {
      await this.#app.allocIpAddresses(vifId, ipAddresses, undefined, force)
    } catch (error) {
      log.error('the IP addresses of the VIF could not be booked in the IP pools', {
        error,
        vifId,
        ipAddresses,
        ...context,
      })
    }
  }

  /** The IP addresses are those of the previous VIF: they must be booked even if the resource set is over its limits */
  async #allocIpAddressesToNewVif(xapi, vifRef, ipAddresses, previousVifId) {
    const vifId = (await xapi.barrier(vifRef)).uuid
    await this.#allocIpAddressesOrLog(vifId, ipAddresses, { previousVifId }, true)
    return vifId
  }

  /**
   * Move the VIF to another network without changing its ID, then apply `props` to it.
   * Unless provided in `props`, its allowed IPs are cleared and, without any allowed IP,
   * its locking mode is reset to `network_default`.
   * If the move succeeds but the new IP addresses cannot be booked, the error is only logged.
   *
   * @param {XoVif['id']} id
   * @param {XoNetwork} network - a network of the same pool
   * @param {EditVifProps} [props]
   * @returns {Promise<void>}
   */
  async moveVifToNetwork(id, network, props = {}) {
    const app = this.#app
    const vif = app.getObject(id, 'VIF')
    const xapi = app.getXapi(vif)
    const oldIpAddresses = getAllowedIpAddresses(vif)
    const ipv4Allowed = props.ipv4Allowed ?? []
    const ipv6Allowed = props.ipv6Allowed ?? []
    const newIpAddresses = ipv4Allowed.concat(ipv6Allowed)

    // released before the move: the IP pools are found through the VIF's current network
    await app.allocIpAddresses(id, undefined, oldIpAddresses)
    try {
      await xapi.callAsync('VIF.move', vif._xapiRef, network._xapiRef)
    } catch (error) {
      await app.allocIpAddresses(id, oldIpAddresses, undefined, true)
      throw error
    }
    // wait for the new network to be known by XO before booking the IP addresses in its IP pools
    await xapi.barrier(vif._xapiRef)
    await this.#allocIpAddressesOrLog(id, newIpAddresses, { networkId: network.id })

    await xapi.editVif(id, {
      ...props,
      ipv4Allowed,
      ipv6Allowed,
      lockingMode: props.lockingMode ?? (newIpAddresses.length === 0 ? VIF_LOCKING_MODE.NETWORK_DEFAULT : undefined),
    })
  }

  /**
   * XAPI cannot modify a MAC address: the VIF is destroyed and recreated with the same settings.
   *
   * Failure outcomes:
   * - the IP addresses cannot be booked in the IP pools of the recreated VIF: the error is only logged
   *   and the ID of the recreated VIF is returned
   * - the recreation fails: the VIF is restored with its original MAC address under a new ID,
   *   and the error is rethrown with this ID in its `restoredVifId` property
   * - the restore fails too: the VIF is lost, the error is rethrown and its settings are logged
   *   so that it can be recreated manually
   *
   * @param {XoVif['id']} id
   * @param {string} mac
   * @returns {Promise<XoVif['id']>} the ID of the recreated VIF, unchanged if the MAC address is already the requested one
   */
  async changeVifMac(id, mac) {
    // validate before any side effect: a deleted VIF with an invalid MAC could not be restored
    assertUnicastMacAddress(mac)

    const app = this.#app
    const vif = app.getObject(id, 'VIF')
    if (mac.toLowerCase() === vif.MAC.toLowerCase()) {
      return id
    }

    const xapi = app.getXapi(vif)
    const xapiVif = app.getXapiObject(vif)
    const ipAddresses = getAllowedIpAddresses(vif)
    const vm = app.getObject(vif.$VM, 'VM')
    // plugged in a separate step: a plug failure must not leave a VIF holding the device
    const mustPlug = xapiVif.currently_attached && isVmRunning(vm)

    // keep every setting: other_config holds the SDN traffic rules and ethtool-tx
    const settings = {
      // on a suspended VM, currently_attached is kept so the VIF is attached on resume
      currently_attached: mustPlug ? false : xapiVif.currently_attached,
      device: xapiVif.device,
      ipv4_allowed: xapiVif.ipv4_allowed,
      ipv6_allowed: xapiVif.ipv6_allowed,
      locking_mode: xapiVif.locking_mode,
      MTU: xapiVif.MTU,
      network: xapiVif.network,
      other_config: xapiVif.other_config,
      qos_algorithm_params: xapiVif.qos_algorithm_params,
      qos_algorithm_type: xapiVif.qos_algorithm_type,
      trunks: xapiVif.trunks,
      VM: xapiVif.VM,
    }

    // released before the deletion: the IP pools need the VIF to find its network
    await app.allocIpAddresses(id, undefined, ipAddresses)
    try {
      await xapi.deleteVif(id)
    } catch (error) {
      await app.allocIpAddresses(id, ipAddresses, undefined, true)
      throw error
    }

    let vifRef
    try {
      vifRef = await xapi.VIF_create(settings, { MAC: mac })
      if (mustPlug) {
        try {
          await xapi.callAsync('VIF.plug', vifRef)
        } catch (error) {
          // free the device for the restore, without hiding the plug error
          await xapi
            .call('VIF.destroy', vifRef)
            .catch(destroyError =>
              log.warn('the VIF with the new MAC address could not be destroyed', { error: destroyError, vifRef })
            )
          throw error
        }
      }
    } catch (error) {
      let restoredVifRef
      try {
        restoredVifRef = await xapi.VIF_create(settings, { MAC: xapiVif.MAC })
      } catch (restoreError) {
        log.error('failed to change the MAC address and to restore the VIF', {
          error: restoreError,
          vifId: id,
          MAC: xapiVif.MAC,
          settings,
        })
        throw error
      }
      if (mustPlug) {
        await xapi
          .callAsync('VIF.plug', restoredVifRef)
          .catch(plugError =>
            log.warn('the VIF has been restored but could not be plugged', { error: plugError, vifId: id })
          )
      }
      const restoredVifId = await this.#allocIpAddressesToNewVif(xapi, restoredVifRef, ipAddresses, id)
      log.warn('failed to change the MAC address, the VIF has been restored', { error, vifId: id, restoredVifId })
      throw Object.assign(error, { restoredVifId })
    }

    return this.#allocIpAddressesToNewVif(xapi, vifRef, ipAddresses, id)
  }
}
