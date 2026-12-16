// Since the fix of VSA-2026-063, xenopsd refuses to start or to receive a VM
// whose serial port is not one of these values. Same rule as `check_serial`:
// https://github.com/xapi-project/xen-api/blob/master/ocaml/xenopsd/xc/device.ml

const SERIAL_OPTIONS = new Set(['server', 'nowait', 'nodelay'])

const isPort = port => /^\d{1,5}$/.test(port) && +port >= 1 && +port <= 65535

const isIpv4 = host => {
  const bytes = host.split('.')
  return bytes.length === 4 && bytes.every(byte => /^\d{1,3}$/.test(byte) && +byte <= 255)
}

export const isValidHvmSerial = value => {
  if (value === 'pty' || value === 'none') {
    return true
  }

  const [address, ...options] = value.split(',')
  if (!options.every(option => SERIAL_OPTIONS.has(option)) || new Set(options).size !== options.length) {
    return false
  }

  const parts = address.split(':')
  if (parts.length !== 3) {
    return false
  }
  const [protocol, host, port] = parts
  return (
    (protocol === 'tcp' || protocol === 'telnet') &&
    (host === '' || host === 'localhost' || isIpv4(host)) &&
    isPort(port)
  )
}

// The serial port of a XAPI VM record when xenopsd refuses it, `undefined`
// otherwise. As in XAPI, `platform` overrides `other_config` even when empty
//
// `commands` removes every refused value: without the one of `platform`, a
// refused value of `other_config` would take effect
export const getInvalidHvmSerial = vm => {
  const field = ['platform', 'other_config'].find(field => vm[field]?.hvm_serial !== undefined)
  if (field === undefined || isValidHvmSerial(vm[field].hvm_serial)) {
    return
  }
  return {
    field,
    value: vm[field].hvm_serial,
    commands: ['platform', 'other_config']
      .filter(field => vm[field]?.hvm_serial !== undefined && !isValidHvmSerial(vm[field].hvm_serial))
      .map(field => `xe vm-param-remove uuid=${vm.uuid} param-name=${field.replace('_', '-')} param-key=hvm_serial`),
  }
}
