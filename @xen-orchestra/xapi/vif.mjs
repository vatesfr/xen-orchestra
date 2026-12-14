import { createLogger } from '@xen-orchestra/log'
import { invalidParameters } from 'xo-common/api-errors.js'

import isVmRunning from './_isVmRunning.mjs'

const { warn } = createLogger('xo:xapi:vif')

export default class Vif {
  // A pool without VLAN filtering (xapi < 26.1.16) ignores the unknown `trunks` field of VIF.create: the VIF would see
  // every VLAN, the opposite of what was asked. The trunks are therefore set by VIF.set_trunks, before the VIF is
  // plugged: a pool without it answers MESSAGE_METHOD_UNKNOWN, which is more reliable than checking for the method
  // beforehand. A VIF whose trunks can't be set is destroyed
  async create(
    {
      currently_attached = true,
      device,
      ipv4_allowed,
      ipv6_allowed,
      locking_mode,
      MTU,
      network,
      other_config = {},
      qos_algorithm_params = {},
      qos_algorithm_type = '',
      trunks,
      VM,
    },
    {
      // duplicated MAC addresses can lead to issues,
      // therefore it should be passed explicitly
      MAC = '',
    } = {}
  ) {
    if (device === undefined) {
      const allowedDevices = await this.call('VM.get_allowed_VIF_devices', VM)
      if (allowedDevices.length === 0) {
        const error = new Error('could not find an allowed VIF device')
        error.poolUuid = this.pool.uuid
        error.vmRef = VM
        throw error
      }

      device = allowedDevices[0]
    }

    const [powerState, ...rest] = await Promise.all([
      this.getField('VM', VM, 'power_state'),
      MTU ?? this.getField('network', network, 'MTU'),
    ])
    ;[MTU] = rest

    const vifRef = await this.call('VIF.create', {
      currently_attached: powerState === 'Suspended' ? currently_attached : undefined,
      device,
      ipv4_allowed,
      ipv6_allowed,
      locking_mode,
      MAC,
      MTU,
      network,
      other_config,
      qos_algorithm_params,
      qos_algorithm_type,
      VM,
    })

    if (trunks !== undefined && trunks.length !== 0) {
      try {
        await this.call('VIF.set_trunks', vifRef, trunks)
      } catch (error) {
        // Unlike a usual rollback, a failed destroy replaces the trunks error: the VIF is then left on the VM, without
        // its restriction and holding its device, and a caller retrying without trunks on that error (createVif in
        // backups) would fail on the device instead. The trunks error is logged
        try {
          await this.call('VIF.destroy', vifRef)
        } catch (destroyError) {
          warn('could not destroy the VIF whose trunks could not be set', { error, vifRef })
          throw destroyError
        }
        if (error.code === 'MESSAGE_METHOD_UNKNOWN') {
          throw invalidParameters('VLAN filtering needs XCP-ng 8.3 with xapi 26.1.16 or later', [
            { field: 'trunks', message: `pool ${this.pool.uuid} has no VLAN filtering` },
          ])
        }
        throw error
      }
    }

    if (currently_attached && isVmRunning(powerState)) {
      await this.callAsync('VIF.plug', vifRef)
    }

    return vifRef
  }
}
