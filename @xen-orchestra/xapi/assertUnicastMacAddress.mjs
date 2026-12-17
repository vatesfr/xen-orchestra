import { invalidParameters } from 'xo-common/api-errors.js'

// unicast only: a multicast MAC address (odd first byte) cannot be assigned to a network interface
const UNICAST_MAC_ADDRESS_REGEX = /^[0-9a-f][02468ace](:[0-9a-f]{2}){5}$/i

export default function assertUnicastMacAddress(mac) {
  if (!UNICAST_MAC_ADDRESS_REGEX.test(mac)) {
    throw invalidParameters(`invalid unicast MAC address: ${mac}`)
  }
}
