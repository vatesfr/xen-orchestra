import { describe, it, mock } from 'node:test'
import { EventEmitter } from 'events'
import { strict as assert } from 'node:assert'

import createSdnController from './index.js'

const noop = () => undefined

// Mimics the xo-server behavior: on reconnection a new Xapi instance is
// created (same pool UUID, same XAPI object $refs)
function createFakeXapi() {
  return {
    objectsFetched: Promise.resolve(),
    pool: { uuid: 'pool-uuid-1' },
    objects: new EventEmitter(),
    call: async () => ['sdn-controller-ca.pem'],
  }
}

function createFakeController() {
  const controller = createSdnController({
    xo: {
      addApiMethods: noop,
      registerRestRoutes: noop,
      getAllXapis: () => [],
      on: noop,
      removeListener: noop,
    },
    getDataDir: async () => '/tmp',
    staticConfig: {},
  })
  controller._installCaCertificateIfNeeded = async () => undefined
  return controller
}

describe('xapi event listeners', () => {
  it('are attached to a new Xapi instance on reconnection', async () => {
    const controller = createFakeController()

    const xapi1 = createFakeXapi()
    await controller._manageXapi(xapi1)
    assert.equal(xapi1.objects.listenerCount('update'), 1)

    // the cleaner detaches the listeners
    controller._handleDisconnectedXapi(xapi1)
    assert.equal(xapi1.objects.listenerCount('update'), 0)

    // a new Xapi instance (same pool UUID, same $refs) is created on
    // reconnection: its objects emitter must be watched again
    const xapi2 = createFakeXapi()
    await controller._manageXapi(xapi2)
    assert.equal(xapi2.objects.listenerCount('update'), 1)
  })

  it('do not leak on repeated connect/disconnect cycles', async () => {
    const controller = createFakeController()
    const xapis = []

    for (let i = 0; i < 3; i++) {
      const xapi = createFakeXapi()
      xapis.push(xapi)
      await controller._manageXapi(xapi)
      controller._handleDisconnectedXapi(xapi)
    }

    for (const xapi of xapis) {
      assert.equal(xapi.objects.listenerCount('update'), 0)
    }
    assert.equal(controller._managedXapis.size, 0)
    assert.equal(controller._xapiCleaners.size, 0)
  })
})
describe('SDN controller reliability', () => {
  it('handles a stale preferred-center host gracefully', async () => {
    const controller = createFakeController()

    const hostUuid = 'stale-host-uuid'
    const networkUuid = 'network-uuid-1'
    const poolUuid = 'pool-uuid-1'
    const xapi = createFakeXapi()

    const staleHost = {
      $ref: `host-ref-${hostUuid}`,
      $id: `host-id-${hostUuid}`,
      uuid: hostUuid,
      name_label: 'stale-host',
      PIFs: [],
      enabled: true,
      $pool: { uuid: poolUuid, $ref: `pool-ref-${poolUuid}`, $id: `${poolUuid}-id` },
    }

    const testNetwork = {
      $ref: 'network-ref-1',
      $id: 'network-id-1',
      $pool: { uuid: poolUuid, $ref: `pool-ref-${poolUuid}`, $id: `${poolUuid}-id`, $xapi: xapi },
      name_label: 'test-network',
      other_config: {
        'xo:sdn-controller:private-network-uuid': networkUuid,
        'xo:sdn-controller:preferred-center': hostUuid,
      },
      $xapi: xapi,
      update_other_config: mock.fn(() => Promise.resolve(testNetwork)),
    }

    const xapiObjects = {
      indexes: {
        type: {
          SDN_controller: [{ protocol: 'pssl', address: '', port: 0 }],
          network: [testNetwork],
          host: [staleHost],
        },
      },
    }

    xapi.barrier = async (ref, obj) => obj ?? testNetwork

    xapi.objects = new EventEmitter()
    xapi.objects.indexes = xapiObjects.indexes

    const getObject = mock.fn(() => {
      const error = new Error(`Object not found: ${hostUuid}`)
      error.code = 'object_not_found'
      throw error
    })
    controller._xo = {
      ...controller._xo,
      getObject,
      getXapiObject: () => undefined,
    }

    controller._getOrCreateOvsdbClient = mock.fn(() => undefined)
    controller._getOrCreateOfChannel = mock.fn(() => undefined)

    await assert.doesNotReject(async () => {
      await controller._handleConnectedXapi(xapi)
    }, /Object not found/)

    assert.equal(getObject.mock.calls.length, 1)
    assert.equal(getObject.mock.calls[0].arguments[0], hostUuid)
    assert.equal(getObject.mock.calls[0].arguments[1], 'host')
  })

  it('handles PIF unplugged when center is undefined', async () => {
    const controller = createFakeController()

    const poolUuid = 'pool-uuid-1'
    const hostId = 'host-1'
    const networkId = 'network-1'
    const xapi = createFakeXapi()
    const xapiObjects = {
      indexes: {
        type: {
          network: [
            {
              $ref: 'network-ref-1',
              $id: networkId,
              $pool: { uuid: poolUuid, $ref: `pool-ref-${poolUuid}`, $id: `${poolUuid}-id` },
              name_label: 'test-network',
              other_config: {
                'xo:sdn-controller:private-network-uuid': 'private-network-uuid',
                'xo:sdn-controller:vni': '100',
              },
            },
          ],
          host: [
            {
              $ref: `host-ref-${hostId}`,
              $id: hostId,
              name_label: 'host-1',
              PIFs: ['pif-ref-1'],
              enabled: true,
              $pool: { uuid: poolUuid, $ref: `pool-ref-${poolUuid}`, $id: `${poolUuid}-id` },
            },
          ],
        },
      },
    }

    xapi.objects = new EventEmitter()
    xapi.objects.indexes = xapiObjects.indexes
    xapi.objectsFetched = Promise.resolve()

    const getObject = mock.fn((id, type) => ({
      $ref: 'network-ref-1',
      $id: networkId,
      $pool: { uuid: poolUuid, $ref: `pool-ref-${poolUuid}`, $id: `${poolUuid}-id` },
      name_label: 'test-network',
      other_config: {
        'xo:sdn-controller:private-network-uuid': 'private-network-uuid',
        'xo:sdn-controller:vni': '100',
      },
    }))

    const getXapiObject = mock.fn(obj => {
      if (obj === undefined) return undefined
      return {
        $ref: obj.$ref,
        $id: obj.$id,
      }
    })

    controller._xo = {
      ...controller._xo,
      getObject,
      getXapiObject,
    }

    await controller._manageXapi(xapi)

    controller.privateNetworks['private-network-uuid'] = {
      uuid: 'private-network-uuid',
      networks: {
        [poolUuid]: {
          $ref: 'network-ref-1',
          $id: networkId,
          $pool: { uuid: poolUuid },
        },
      },
      center: undefined,
    }

    const pif = {
      $ref: 'pif-ref-1',
      $id: 'pif-id-1',
      $pool: { uuid: poolUuid, $ref: `pool-ref-${poolUuid}`, $id: `${poolUuid}-id` },
      $host: { $ref: `host-ref-${hostId}`, $id: hostId, $pool: { uuid: poolUuid } },
      $network: { $ref: 'network-ref-1', $id: networkId, name_label: 'test-network' },
      currently_attached: false,
      device: 'eth0',
    }

    await assert.doesNotReject(async () => {
      await controller._pifUpdated(pif)
    })
  })

  it('cleans up partial state when addNetwork fails', async () => {
    const controller = createFakeController()

    const networkUuid = 'network-uuid-1'
    const poolUuid = 'pool-uuid-1'
    const networkId = 'network-1'
    const xapi = createFakeXapi()

    const createHost = hostId => ({
      $ref: `host-ref-${hostId}`,
      $id: hostId,
      uuid: hostId,
      name_label: hostId,
      enabled: true,
      $metrics: { live: true },
      $pool: { uuid: poolUuid, $ref: `pool-ref-${poolUuid}`, $id: `${poolUuid}-id` },
      // host-1 has no PIF on the private network: addHost fails on it,
      // while host-2 is eligible and gets elected center
      $PIFs: hostId === 'host-2' ? [{ network: `network-ref-${networkId}`, currently_attached: true }] : [],
    })
    const host1 = createHost('host-1')
    const host2 = createHost('host-2')

    const testNetwork = {
      $ref: `network-ref-${networkId}`,
      $id: networkId,
      name_label: 'test-network',
      other_config: {
        'xo:sdn-controller:private-network-uuid': networkUuid,
        'xo:sdn-controller:vni': '100',
      },
      $PIFs: [{ $tunnel_access_PIF_of: [{ $transport_PIF: { ip_configuration_mode: 'static' } }] }],
      $pool: { uuid: poolUuid, $ref: `pool-ref-${poolUuid}`, $id: `${poolUuid}-id`, $xapi: xapi },
      $xapi: xapi,
    }

    xapi.objects.indexes = {
      type: {
        SDN_controller: [{ protocol: 'pssl', address: '', port: 0 }],
        network: [testNetwork],
        host: [host1, host2],
      },
    }
    xapi.barrier = async ref => (ref === testNetwork.$ref ? testNetwork : undefined)
    xapi.getRecord = async () => testNetwork

    // OVSDB clients that reset fine; the addNetwork failure comes from the
    // missing PIF of host-1, leaving the elected center (host-2) set without
    // being registered in _starCenters
    const ovsdbClient = { resetForNetwork: async () => undefined }
    controller.ovsdbClients = { [host1.$ref]: ovsdbClient, [host2.$ref]: ovsdbClient }

    controller._getOrCreateOvsdbClient = mock.fn(() => undefined)
    controller._getOrCreateOfChannel = mock.fn(() => undefined)

    await assert.doesNotReject(async () => {
      await controller._handleConnectedXapi(xapi)
    })

    assert.equal(controller.privateNetworks[networkUuid], undefined)
    assert.equal(controller._networks.size, 0)
    assert.equal(controller._starCenters.size, 0)
  })
})

describe('a host joining a pool with private networks', () => {
  function makeJoiningHost(xapi) {
    return {
      $type: 'host',
      $ref: 'host-ref-1',
      $id: 'host-id-1',
      $xapi: xapi,
      name_label: 'joining-host',
      enabled: false,
      PIFs: [],
      $pool: { uuid: 'pool-uuid-1', $ref: 'pool-ref-1', $id: 'pool-id-1', name_label: 'pool' },
    }
  }

  it('creates the OVSDB client when the just-joined host becomes enabled', async () => {
    const controller = createFakeController()
    const xapi = createFakeXapi()
    xapi.objects = new EventEmitter()
    xapi.objects.indexes = { type: {} }

    controller._getOrCreateOfChannel = mock.fn(() => undefined)
    controller._setBridgeControllerForHost = mock.fn()

    const host = makeJoiningHost(xapi)
    controller._objectsAdded({ 'host-id-1': host })

    // the host is not enabled yet: no client on the add event
    assert.equal(controller.ovsdbClients[host.$ref], undefined)
    assert.deepEqual(controller._newHosts, [host])

    // the host becomes enabled: the client must be created by the update path
    host.enabled = true
    host.PIFs = ['pif-ref-1']
    controller._objectsUpdated({ 'host-id-1': host })
    await new Promise(resolve => setImmediate(resolve))

    assert.notEqual(controller.ovsdbClients[host.$ref], undefined)
    assert.deepEqual(controller._newHosts, [])
  })

  it('adds the host to the private networks through its tunnels', async () => {
    const controller = createFakeController()
    const xapi = createFakeXapi()

    const network = { $ref: 'network-ref-1', name_label: 'test-network' }
    const accessPif = {
      $ref: 'pif-ref-tunnel',
      host: 'host-ref-1',
      device: 'tunnel0',
      currently_attached: true,
      $network: network,
    }
    // a tunnel for another host must be ignored
    xapi.objects.indexes = {
      type: {
        tunnel: [
          { $ref: 'tunnel-ref-1', access_PIF: 'pif-ref-tunnel' },
          { $ref: 'tunnel-ref-2', access_PIF: 'pif-ref-other-host' },
        ],
      },
    }
    xapi.getObjectByRef = ref =>
      ref === accessPif.$ref ? accessPif : { $ref: 'pif-ref-other-host', host: 'host-ref-other', $network: network }

    const host = makeJoiningHost(xapi)
    host.enabled = true

    const addHostToPrivateNetwork = mock.fn(async () => undefined)
    controller._addHostToPrivateNetwork = addHostToPrivateNetwork

    await controller._addHostToPrivateNetworks(host)

    // only the tunnel whose access PIF belongs to the host is processed
    assert.equal(addHostToPrivateNetwork.mock.calls.length, 1)
    assert.equal(addHostToPrivateNetwork.mock.calls[0].arguments[0], host)
    assert.equal(addHostToPrivateNetwork.mock.calls[0].arguments[1], network)
  })
})

describe('a host ejected from a pool with private networks', () => {
  function makeEjectContext() {
    const controller = createFakeController()
    const xapi = createFakeXapi()
    xapi.objects = new EventEmitter()
    xapi.objects.indexes = { type: {} }

    const poolUuid = 'pool-uuid-1'
    const host = {
      $type: 'host',
      $ref: 'host-ref-1',
      $id: 'host-id-1',
      $xapi: xapi,
      name_label: 'ejected-host',
      enabled: true,
      PIFs: [],
      $pool: { uuid: poolUuid, $ref: 'pool-ref-1', $id: 'pool-id-1', name_label: 'pool' },
    }

    const network = {
      $ref: 'network-ref-1',
      $id: 'network-id-1',
      $pool: { uuid: poolUuid, $ref: 'pool-ref-1', $id: 'pool-id-1', $xapi: xapi },
      name_label: 'test-network',
    }

    const addNetwork = mock.fn(async () => undefined)
    controller.privateNetworks = {
      // the network of the pool of the removed host
      'private-network-uuid-1': {
        uuid: 'private-network-uuid-1',
        networks: { [poolUuid]: network },
        center: { $ref: 'host-ref-2' },
        addNetwork,
      },
      // a network of another pool must not be touched
      'private-network-uuid-2': {
        uuid: 'private-network-uuid-2',
        networks: { 'pool-uuid-2': { $ref: 'network-ref-2' } },
        center: { $ref: 'host-ref-3' },
        addNetwork: mock.fn(async () => undefined),
      },
    }

    // a client of the removed host, to check it is dropped
    const ovsdbClient = { host }
    controller.ovsdbClients = { [host.$ref]: ovsdbClient }
    controller.ofChannels = { [host.$ref]: { host } }

    return { controller, xapi, host, network, addNetwork }
  }

  it('rewires the private networks of the host pool', async () => {
    const { controller, xapi, host, network, addNetwork } = makeEjectContext()

    controller._objectsRemoved(xapi, { 'host-id-1': host })
    await new Promise(resolve => setImmediate(resolve))

    // the client and channel of the removed host are dropped
    assert.equal(controller.ovsdbClients[host.$ref], undefined)
    assert.equal(controller.ofChannels[host.$ref], undefined)

    // the network of the host's pool is re-registered: this is what removes
    // the stale tunnel legs (resetForNetwork) on the remaining hosts
    assert.equal(addNetwork.mock.calls.length, 1)
    assert.equal(addNetwork.mock.calls[0].arguments[0], network)
  })

  it('does not rewire for a non-host object removal', async () => {
    const { controller, xapi, addNetwork } = makeEjectContext()

    controller._objectsRemoved(xapi, { 'pif-id-1': { $type: 'PIF', $ref: 'pif-ref-1', $id: 'pif-id-1' } })
    await new Promise(resolve => setImmediate(resolve))

    assert.equal(addNetwork.mock.calls.length, 0)
  })
})

describe('VIF traffic rules', () => {
  // a VIF on a host where the XAPI plugin fails to apply (or remove) the rule
  function controllerWithFailingPlugin() {
    const writes = []
    const vif = {
      uuid: 'vif-uuid-1',
      MAC: '00:16:3e:00:00:01',
      $pool: {},
      $VM: { $resident_on: { uuid: 'host-uuid-1' } },
      other_config: {},
      update_other_config: async (key, value) => writes.push([key, value]),
    }
    const controller = createFakeController()
    controller._xo.getObject = () => ({ id: 'vif-1' })
    controller._xo.getXapiObject = () => vif
    controller._setPoolControllerIfNeeded = async () => undefined
    controller._getOrCreateOvsdbClient = () => ({ getOfPortForVif: async () => 7 })
    controller._getOrCreateOfChannel = async () => ({
      addRule: async () => {
        throw new Error('XENAPI_PLUGIN_FAILURE(add-rule)')
      },
      deleteRule: async () => {
        throw new Error('XENAPI_PLUGIN_FAILURE(del-rule)')
      },
    })
    return { controller, writes }
  }
  const rule = { allow: true, direction: 'from/to', ipRange: '192.0.2.0/24', port: 22, protocol: 'TCP', vifId: 'vif-1' }

  it("through the API, a rule the host can't install fails the call and isn't recorded", async () => {
    const { controller, writes } = controllerWithFailingPlugin()

    await assert.rejects(controller._addRule(rule, { strict: true }), /XENAPI_PLUGIN_FAILURE/)
    assert.deepEqual(writes, [])
  })

  it("through the API, a rule the host can't remove fails the call and stays recorded", async () => {
    const { controller, writes } = controllerWithFailingPlugin()

    await assert.rejects(controller._deleteRule(rule, true, { strict: true }), /XENAPI_PLUGIN_FAILURE/)
    assert.deepEqual(writes, [])
  })
})

describe('network traffic rules', () => {
  // a network on a pool where the XAPI plugin fails to apply (or remove) the rule
  function controllerWithFailingPlugin(otherConfig = {}) {
    const writes = []
    const network = {
      $ref: 'OpaqueRef:network-1',
      $PIFs: [{ host: 'host-1' }],
      $pool: {},
      other_config: otherConfig,
      update_other_config: async (key, value) => writes.push([key, value]),
      $xapi: { barrier: async () => network },
    }
    const controller = createFakeController()
    controller._xo.getObject = () => ({ id: 'network-1' })
    controller._xo.getXapiObject = () => network
    controller._setPoolControllerIfNeeded = async () => undefined
    controller._getOrCreateOfChannel = async () => ({
      addNetworkRule: async () => {
        throw new Error('XENAPI_PLUGIN_FAILURE(add-rule)')
      },
      deleteNetworkRule: async () => {
        throw new Error('XENAPI_PLUGIN_FAILURE(del-rule)')
      },
    })
    return { controller, writes }
  }
  const rule = {
    allow: true,
    direction: 'from/to',
    ipRange: '192.0.2.0/24',
    port: 22,
    protocol: 'TCP',
    networkId: 'network-1',
  }
  const recorded = {
    'xo:sdn-controller:of-rules': JSON.stringify([JSON.stringify({ ...rule, networkId: undefined, cookie: '0x1' })]),
  }

  it("through the API, a rule the host can't install fails the call and isn't recorded", async () => {
    const { controller, writes } = controllerWithFailingPlugin()

    await assert.rejects(controller._addNetworkRule(rule, { strict: true }), /XENAPI_PLUGIN_FAILURE/)
    assert.deepEqual(writes, [])
  })

  it("through the API, a rule the host can't remove fails the call and stays recorded", async () => {
    const { controller, writes } = controllerWithFailingPlugin(recorded)

    await assert.rejects(controller._deleteNetworkOfRule(rule, true, { strict: true }), /XENAPI_PLUGIN_FAILURE/)
    assert.deepEqual(writes, [])
  })

  it('applied again on events, an error is logged, not thrown', async () => {
    const { controller } = controllerWithFailingPlugin(recorded)

    await assert.doesNotReject(controller._addNetworkRule(rule))
    await assert.doesNotReject(controller._deleteNetworkOfRule(rule))
  })
})
