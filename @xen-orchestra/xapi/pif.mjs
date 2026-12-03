import { incorrectState } from 'xo-common/api-errors.js'
import { Ref } from 'xen-api'

function assertPif(pif, { physical }) {
  if (pif.management) {
    throw incorrectState({ actual: true, expected: false, object: pif.uuid, property: 'management' })
  }

  if (pif.physical !== physical) {
    throw incorrectState({ actual: pif.physical, expected: physical, object: pif.uuid, property: 'physical' })
  }
}

export default class Pif {
  // a forgotten physical PIF comes back after a PIF scan of its host
  // TODO: check if PIF is attached before
  async forget(ref) {
    assertPif(await this.getRecord('PIF', ref), { physical: true })

    await this.callAsync('PIF.forget', ref)
  }

  // destroys the VLAN, bond or tunnel of a virtual PIF
  async destroy(ref) {
    const pif = await this.getRecord('PIF', ref)
    assertPif(pif, { physical: false })

    if (Ref.isNotEmpty(pif.VLAN_master_of)) {
      await this.callAsync('VLAN.destroy', pif.VLAN_master_of)
      return
    }

    const [bondRef] = pif.bond_master_of
    if (bondRef !== undefined) {
      await this.callAsync('Bond.destroy', bondRef)
      return
    }

    const [tunnelRef] = pif.tunnel_access_PIF_of
    if (tunnelRef !== undefined) {
      await this.callAsync('PIF.unplug', ref)
      await this.callAsync('tunnel.destroy', tunnelRef)
      return
    }

    throw incorrectState({
      actual: 'other',
      expected: 'VLAN, bond or tunnel',
      object: pif.uuid,
      property: 'type',
    })
  }
}
