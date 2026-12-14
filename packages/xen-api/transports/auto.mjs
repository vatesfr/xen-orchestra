import jsonRpc from './json-rpc.mjs'
import UnsupportedTransport from './_UnsupportedTransport.mjs'
import xmlRpc from './xml-rpc.mjs'
import xoProxy from './xo-proxy.mjs'

const defaultFactories = [jsonRpc, xmlRpc]

// When the HTTP proxy is an xo-proxy, its XAPI relay is tried first: an older
// proxy which does not know it, or a host which does not speak JSON-RPC, falls
// back to the usual transports through the HTTP tunnel.
const relayFactories = [xoProxy, jsonRpc, xmlRpc]

export default opts => {
  const factories = opts.xoProxy ? relayFactories : defaultFactories
  const { length } = factories
  let i = 0

  let call, current
  function create() {
    current = factories[i++](opts)
    const transport = current
    if (i < length) {
      const currentI = i
      call = (method, args) =>
        transport(method, args).catch(error => {
          if (error instanceof UnsupportedTransport) {
            if (currentI === i) {
              // not changed yet
              create()
            }
            return call(method, args)
          }

          throw error
        })
    } else {
      call = transport
    }
  }
  create()

  const transport = (method, args) => call(method, args)

  // the relay client when the transport in use is the relay of an xo-proxy
  Object.defineProperty(transport, 'relay', { get: () => current.relay })
  return transport
}
