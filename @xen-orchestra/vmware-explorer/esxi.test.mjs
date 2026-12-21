import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { once } from 'node:events'

import { connectedEsxi, DATACENTERS, FakeVimClient, moRef, page, response } from './esxi.fixtures.mjs'
import Esxi from './esxi.mjs'
import { VECTURA_BIN } from './_vectura.mjs'

describe('search', function () {
  it('destroys the container view it created', async function () {
    const { esxi, vimClient } = await connectedEsxi({ responses: { RetrievePropertiesEx: () => page([]) } })

    await esxi.search('VirtualMachine', ['config'])

    const destroyed = vimClient.callsTo('DestroyView')
    assert.equal(destroyed.length, 1)
    assert.deepEqual(destroyed[0].args, { _this: moRef('ContainerView', 'session[42]view-1') })
  })

  it('returns an empty result instead of throwing on an empty inventory', async function () {
    // no `returnval` at all
    const { esxi, vimClient } = await connectedEsxi({ responses: { RetrievePropertiesEx: () => ({}) } })

    assert.deepEqual(await esxi.search('VirtualMachine', ['config']), {})
    assert.equal(vimClient.callsTo('DestroyView').length, 1)
  })

  it('keeps falsy scalars', async function () {
    const { esxi } = await connectedEsxi({
      responses: {
        RetrievePropertiesEx: () =>
          page([
            {
              obj: moRef('VirtualMachine', 'vm-1'),
              propSet: [
                { name: 'empty', val: { $value: '', attributes: { 'xsi:type': 'string' } } },
                { name: 'zero', val: { $value: 0 } },
                { name: 'no', val: { $value: false } },
              ],
            },
          ]),
      },
    })

    assert.deepEqual(await esxi.search('VirtualMachine', ['empty', 'zero', 'no']), {
      'vm-1': { empty: '', zero: 0, no: false },
    })
  })

  it('handles an object without any readable property', async function () {
    const { esxi } = await connectedEsxi({
      responses: { RetrievePropertiesEx: () => page({ obj: moRef('VirtualMachine', 'vm-1') }) },
    })

    assert.deepEqual(await esxi.search('VirtualMachine', ['config']), { 'vm-1': {} })
  })

  it('merges the pages of an object split across them', async function () {
    let continued = 0
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        RetrievePropertiesEx: () =>
          page(
            [{ obj: moRef('VirtualMachine', 'vm-1'), propSet: [{ name: 'name', val: { $value: 'vm' } }] }],
            'token-1'
          ),
        ContinueRetrievePropertiesEx: () =>
          ++continued === 1
            ? page(
                [
                  {
                    obj: moRef('VirtualMachine', 'vm-1'),
                    propSet: [{ name: 'runtime', val: { attributes: {}, powerState: 'poweredOn' } }],
                  },
                ],
                'token-1'
              )
            : page([{ obj: moRef('VirtualMachine', 'vm-2'), propSet: [{ name: 'name', val: { $value: 'other' } }] }]),
      },
    })

    assert.deepEqual(await esxi.search('VirtualMachine', ['name', 'runtime']), {
      'vm-1': { name: 'vm', runtime: { powerState: 'poweredOn' } },
      'vm-2': { name: 'other' },
    })
    // the retrieval was consumed entirely, there is nothing to cancel
    assert.equal(vimClient.callsTo('CancelRetrievePropertiesEx').length, 0)
    assert.equal(vimClient.callsTo('DestroyView').length, 1)
  })

  it('cancels an interrupted retrieval and still destroys the view', async function () {
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        RetrievePropertiesEx: () => page([], 'token-1'),
        ContinueRetrievePropertiesEx: () => {
          throw new Error('connection reset')
        },
      },
    })

    await assert.rejects(esxi.search('VirtualMachine', ['config']), /connection reset/)

    assert.deepEqual(vimClient.callsTo('CancelRetrievePropertiesEx')[0].args, {
      _this: moRef('PropertyCollector', 'propertyCollector'),
      token: 'token-1',
    })
    assert.equal(vimClient.callsTo('DestroyView').length, 1)
  })

  it('asks for a bounded page size', async function () {
    const { esxi, vimClient } = await connectedEsxi({ responses: { RetrievePropertiesEx: () => page([]) } })

    await esxi.search('VirtualMachine', ['config'], { maxObjects: 10 })

    assert.deepEqual(vimClient.callsTo('RetrievePropertiesEx')[0].args.options, {
      attributes: { 'xsi:type': 'RetrieveOptions' },
      maxObjects: 10,
    })
  })
})

describe('getInventory', function () {
  it('reads every kind of object once, with the properties it needs only', async function () {
    const typesByPage = {
      Datacenter: DATACENTERS,
      HostSystem: [
        {
          obj: moRef('HostSystem', 'host-10'),
          propSet: [
            { name: 'name', val: { $value: 'esx1' } },
            { name: 'parent', val: moRef('ClusterComputeResource', 'domain-c7') },
          ],
        },
      ],
      // the cluster sits in a subfolder of the host folder of its datacenter
      ComputeResource: [
        {
          obj: moRef('ClusterComputeResource', 'domain-c7'),
          propSet: { name: 'parent', val: moRef('Folder', 'group-h20') },
        },
      ],
      Folder: [
        { obj: moRef('Folder', 'group-h20'), propSet: { name: 'parent', val: moRef('Folder', 'group-h4') } },
        { obj: moRef('Folder', 'group-h4'), propSet: { name: 'parent', val: moRef('Datacenter', 'datacenter-1') } },
      ],
      Datastore: [
        {
          obj: moRef('Datastore', 'datastore-11'),
          propSet: [
            { name: 'summary', val: { name: 'ds1', accessible: 'true' } },
            {
              name: 'host',
              val: {
                DatastoreHostMount: [
                  { key: moRef('HostSystem', 'host-10'), mountInfo: { mounted: 'true', accessible: 'true' } },
                  { key: moRef('HostSystem', 'host-11'), mountInfo: { mounted: 'true', accessible: 'false' } },
                ],
              },
            },
          ],
        },
      ],
      Network: [{ obj: moRef('DistributedVirtualPortgroup', 'dvportgroup-5'), propSet: { name: 'name', val: 'prod' } }],
      DistributedVirtualPortgroup: [
        {
          obj: moRef('DistributedVirtualPortgroup', 'dvportgroup-5'),
          propSet: [
            { name: 'key', val: 'dvpg-key' },
            { name: 'config.defaultPortConfig', val: { attributes: {}, vlan: { vlanId: '12' } } },
          ],
        },
      ],
      VirtualMachine: [
        {
          obj: moRef('VirtualMachine', 'vm-1'),
          propSet: [
            { name: 'config.name', val: 'web' },
            { name: 'config.firmware', val: 'efi' },
            { name: 'config.hardware.memoryMB', val: '1024' },
            { name: 'runtime.powerState', val: 'poweredOn' },
            { name: 'runtime.host', val: moRef('HostSystem', 'host-10') },
            {
              name: 'config.hardware.device',
              val: {
                attributes: { 'xsi:type': 'ArrayOfVirtualDevice' },
                VirtualDevice: {
                  attributes: { 'xsi:type': 'VirtualVmxnet3' },
                  key: '4000',
                  macAddress: '00:50:56:aa:bb:cc',
                  backing: { port: { portgroupKey: 'dvpg-key' } },
                },
              },
            },
          ],
        },
      ],
    }
    const { esxi, vimClient } = await connectedEsxi({
      responses: { RetrievePropertiesEx: ({ specSet }) => page(typesByPage[specSet[0].propSet[0].type] ?? []) },
    })
    vimClient.serviceContent.about = { name: 'VMware vCenter Server', instanceUuid: 'vc-1' }

    const inventory = await esxi.getInventory()

    const requested = vimClient.callsTo('RetrievePropertiesEx').map(({ args }) => args.specSet[0].propSet[0])
    const vmSpec = requested.find(({ type }) => type === 'VirtualMachine')
    assert.ok(!vmSpec.pathSet.includes('config'), 'the whole config is never requested')
    assert.equal(vimClient.callsTo('DestroyView').length, requested.length)

    assert.equal(inventory.product, 'VMware vCenter Server')
    assert.equal(inventory.instanceUuid, 'vc-1')
    assert.deepEqual(inventory.hosts, [
      { id: 'host-10', name: 'esx1', parent: 'domain-c7', datacenter: 'datacenter-1' },
    ])
    assert.deepEqual(inventory.datastores[0].hosts, ['host-10'], 'only the hosts which can reach the datastore')
    assert.deepEqual(inventory.networks, [{ id: 'dvportgroup-5', name: 'prod', distributed: true, vlan: 12 }])
    const [vm] = inventory.vms
    assert.equal(vm.id, 'vm-1')
    assert.equal(vm.firmware, 'uefi')
    assert.equal(vm.memory, 1024 * 1024 * 1024)
    assert.equal(vm.host, 'host-10')
    assert.equal(vm.nics[0].network, 'dvportgroup-5')
    assert.deepEqual(vm.disks, [])
  })
})

describe('connection', function () {
  it('emits ready once the datacenters are known, without one request per datastore', async function () {
    const vimClient = new FakeVimClient()
    const esxi = new Esxi('esxi.test', 'user', 'password', true, { vimClient })

    await once(esxi, 'ready')

    assert.deepEqual(vimClient.methods.toSorted(), [
      'CreateContainerView',
      'CreateContainerView',
      'DestroyView',
      'DestroyView',
      'RetrievePropertiesEx',
      'RetrievePropertiesEx',
    ])
  })

  it('resolves the datacenter of a datastore when downloading', async function () {
    const requests = []
    const { esxi } = await connectedEsxi({
      fetch: async (url, options) => {
        requests.push({ url, options })
        return response({ status: 206 })
      },
    })

    await esxi.download('ds main', 'vm/vm.vmdk', { range: '0-511' })

    const { url, options } = requests[0]
    assert.equal(url.host, 'esxi.test')
    assert.equal(url.pathname, '/folder/vm/vm.vmdk')
    assert.equal(url.searchParams.get('dsName'), 'ds main')
    assert.equal(url.searchParams.get('dcPath'), 'dc-main')
    assert.equal(options.headers.Range, 'bytes=0-511')
    // a request body has no content type
    assert.equal(options.headers['content-type'], undefined)
  })

  it('maps the datastores of every datacenter', async function () {
    const requested = []
    const { esxi } = await connectedEsxi({
      fetch: async url => {
        requested.push(url.searchParams.get('dcPath'))
        return response()
      },
    })

    await esxi.download('ds2', 'a.vmdk')
    await esxi.download('ds3', 'a.vmdk')

    assert.deepEqual(requested, ['dc-main', 'dc-other'])
  })

  it('closes the session', async function () {
    const { esxi, vimClient } = await connectedEsxi()

    await esxi.close()

    assert.equal(vimClient.closed, true)
  })
})

describe('download', function () {
  const downloadEsxi = async fetchImplementation => {
    const requests = []
    const { esxi } = await connectedEsxi({
      fetch: async (url, options) => {
        requests.push({ url, options })
        return fetchImplementation(requests.length, options)
      },
    })
    return { esxi, requests }
  }

  it('reuses the session cookie instead of authenticating on every request', async function () {
    const { esxi, requests } = await downloadEsxi(() =>
      response({ headers: { 'set-cookie': 'vmware_soap_session="42"; Path=/; HttpOnly' } })
    )

    await esxi.download('ds2', 'a.vmdk')
    await esxi.download('ds2', 'a.vmdk')

    assert.equal(requests[0].options.headers.Authorization?.startsWith('Basic '), true)
    assert.equal(requests[1].options.headers.Authorization, undefined)
    assert.equal(requests[1].options.headers.cookie, 'vmware_soap_session="42"')
  })

  it('authenticates again when the session expired', async function () {
    const { esxi, requests } = await downloadEsxi((attempt, options) => {
      if (attempt === 1) {
        return response({ headers: { 'set-cookie': 'vmware_soap_session="42"' } })
      }
      // the host rejects the cookie of an expired session
      return options.headers.cookie !== undefined
        ? response({ status: 401, statusText: 'Unauthorized' })
        : response({ headers: { 'set-cookie': 'vmware_soap_session="1337"' } })
    })

    await esxi.download('ds2', 'a.vmdk')
    await esxi.download('ds2', 'a.vmdk', { retryDelay: 1 })

    assert.equal(requests.length, 3)
    assert.equal(requests[1].options.headers.cookie, 'vmware_soap_session="42"')
    // the retry falls back to the credentials, and picks up the new session
    assert.equal(requests[2].options.headers.Authorization?.startsWith('Basic '), true)
  })

  it('does not retry a missing file', async function () {
    const { esxi, requests } = await downloadEsxi(() =>
      response({ status: 404, statusText: 'Not Found', body: 'no such file' })
    )

    await assert.rejects(esxi.download('ds2', 'missing.vmdk'), error => {
      assert.match(error.message, /^404 Not Found /)
      assert.equal(error.cause.status, 404)
      assert.equal(error.cause.body, 'no such file')
      return true
    })
    assert.equal(requests.length, 1)
  })

  it('does not retry an unknown datastore', async function () {
    const { esxi, requests } = await downloadEsxi(() => response())

    await assert.rejects(esxi.download('not-a-datastore', 'a.vmdk'))

    assert.equal(requests.length, 0)
  })

  it('retries a network failure', async function () {
    const { esxi, requests } = await downloadEsxi(attempt => {
      if (attempt < 3) {
        const error = new TypeError('fetch failed')
        error.cause = { code: 'ECONNRESET' }
        throw error
      }
      return response()
    })

    await esxi.download('ds2', 'a.vmdk', { retryDelay: 1 })

    assert.equal(requests.length, 3)
  })

  it('gives up after the last retry', async function () {
    const { esxi, requests } = await downloadEsxi(() => response({ status: 503, statusText: 'Service Unavailable' }))

    await assert.rejects(esxi.download('ds2', 'a.vmdk', { retries: 2, retryDelay: 1 }), { message: /^503 / })

    assert.equal(requests.length, 3)
  })

  it('stops retrying when aborted', async function () {
    const controller = new AbortController()
    const { esxi, requests } = await downloadEsxi(() => {
      controller.abort()
      const error = new Error('socket hang up')
      error.code = 'ECONNRESET'
      throw error
    })

    await assert.rejects(esxi.download('ds2', 'a.vmdk', { retryDelay: 1, signal: controller.signal }), {
      name: 'AbortError',
    })
    assert.equal(requests.length, 1)
  })

  it('fails when the host answers more than the requested range', async function () {
    // reading the answer as if it were the range would use as much memory as the file is big
    const { esxi, requests } = await downloadEsxi(() => response({ status: 200, body: Buffer.alloc(4096) }))

    await assert.rejects(esxi.download('ds2', 'a.vmdk', { range: '0-511', retryDelay: 1 }), {
      code: 'RANGE_IGNORED',
      message: /^the range 0-511 was ignored by the host \(status 200, 4096 bytes\)/,
    })
    assert.equal(requests.length, 1)
  })

  it('fails when the size of the answer to a range is unknown', async function () {
    // a chunked answer cannot be checked, and `Number(null)` is 0: the whole file used to pass
    const { esxi } = await downloadEsxi(() => ({
      status: 200,
      statusText: 'OK',
      headers: new Headers(),
      body: { cancel: async () => {} },
      arrayBuffer: async () => new ArrayBuffer(4096),
    }))

    await assert.rejects(esxi.download('ds2', 'huge.vmdk', { range: '0-2047', retryDelay: 1 }), {
      code: 'RANGE_IGNORED',
      message: /^the range 0-2047 was ignored by the host \(status 200, null bytes\)/,
    })
  })

  it('accepts a whole file answered to a range which covers it', async function () {
    // what `/folder` does for a vmdk descriptor of a few hundred bytes read as `0-511`
    const { esxi } = await downloadEsxi(() => response({ status: 200, body: Buffer.alloc(293) }))

    const res = await esxi.download('ds2', 'descriptor.vmdk', { range: '0-511' })

    assert.equal((await res.arrayBuffer()).byteLength, 293)
  })

  it('fails when a range not starting at the first byte is answered with a 200', async function () {
    // such an answer starts at the first byte, using it would read the wrong offset
    const { esxi } = await downloadEsxi(() => response({ status: 200, body: Buffer.alloc(16) }))

    await assert.rejects(esxi.download('ds2', 'a.vmdk', { range: '2048-2063', retryDelay: 1 }), {
      code: 'RANGE_IGNORED',
      message: /^the range 2048-2063 was ignored by the host/,
    })
  })
})

// a RetrievePropertiesEx response for a single object and a single property
const propertyOf = (type, id, name, val) => ({
  returnval: { objects: [{ obj: moRef(type, id), propSet: [{ name, val }] }] },
})

const taskInfo = (state, extra = {}) =>
  propertyOf('Task', 'task-1', 'info', {
    attributes: { 'xsi:type': 'TaskInfo' },
    key: 'task-1',
    state,
    ...extra,
  })

const startedTask = () => ({ returnval: moRef('Task', 'task-1') })

describe('shutdown', function () {
  /**
   * @param {object} params
   * @param {string} [params.toolsStatus] - `guest.toolsRunningStatus`
   * @param {Array<string | Error>} params.powerStates - successive answers for `runtime.powerState`, an
   * error is thrown, the last one repeats
   * @param {() => object} [params.shutdownGuest] - answer to `ShutdownGuest`, may throw
   * @param {string} [params.powerOffState] - state of the `PowerOffVM_Task`
   */
  const shutdownEsxi = ({
    toolsStatus = 'guestToolsRunning',
    powerStates,
    shutdownGuest = () => ({}),
    powerOffState = 'success',
  }) => {
    const states = [...powerStates]
    return connectedEsxi({
      responses: {
        ShutdownGuest: shutdownGuest,
        PowerOffVM_Task: () => startedTask(),
        RetrievePropertiesEx: ({ specSet }) => {
          const { pathSet, type } = specSet[0].propSet[0]
          if (type === 'Task') {
            return powerOffState === 'success'
              ? taskInfo('success')
              : taskInfo(powerOffState, {
                  error: {
                    attributes: { 'xsi:type': 'LocalizedMethodFault' },
                    fault: { attributes: { 'xsi:type': 'InvalidPowerState' } },
                    localizedMessage: 'The attempted operation cannot be performed in the current state (Powered off).',
                  },
                })
          }
          if (pathSet[0] === 'guest.toolsRunningStatus') {
            return propertyOf('VirtualMachine', 'vm-1', pathSet[0], toolsStatus)
          }
          const state = states.length > 1 ? states.shift() : states[0]
          if (state instanceof Error) {
            throw state
          }
          return propertyOf('VirtualMachine', 'vm-1', pathSet[0], state)
        },
      },
    })
  }

  it('asks the guest to shut down and waits for it', async function () {
    const { esxi, vimClient } = await shutdownEsxi({ powerStates: ['poweredOn', 'poweredOn', 'poweredOff'] })

    assert.equal(await esxi.shutdown('vm-1', { pollInterval: 1 }), 'shutdown')
    assert.deepEqual(vimClient.callsTo('ShutdownGuest')[0].args, { _this: 'vm-1' })
    assert.equal(vimClient.callsTo('PowerOffVM_Task').length, 0)
  })

  it('powers the VM off when the VMware tools do not run', async function () {
    const { esxi, vimClient } = await shutdownEsxi({ toolsStatus: 'guestToolsNotRunning', powerStates: ['poweredOn'] })

    assert.equal(await esxi.shutdown('vm-1', { pollInterval: 1 }), 'powerOff')
    assert.equal(vimClient.callsTo('ShutdownGuest').length, 0)
    assert.equal(vimClient.callsTo('PowerOffVM_Task').length, 1)
  })

  it('powers the VM off when the guest refuses, or does not shut down in time', async function () {
    const refusing = await shutdownEsxi({
      powerStates: ['poweredOn'],
      shutdownGuest: () => {
        throw Object.assign(new Error('ToolsUnavailable'), { code: 'ToolsUnavailable' })
      },
    })
    assert.equal(await refusing.esxi.shutdown('vm-1', { pollInterval: 1 }), 'powerOff')

    const stuck = await shutdownEsxi({ powerStates: ['poweredOn'] })
    assert.equal(await stuck.esxi.shutdown('vm-1', { pollInterval: 1, timeout: 5 }), 'powerOff')
    assert.equal(stuck.vimClient.callsTo('PowerOffVM_Task').length, 1)
  })

  it('polls again when reading the power state fails transiently', async function () {
    const reset = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
    const { esxi, vimClient } = await shutdownEsxi({ powerStates: ['poweredOn', reset, 'poweredOn', 'poweredOff'] })

    assert.equal(await esxi.shutdown('vm-1', { pollInterval: 1 }), 'shutdown')
    assert.equal(vimClient.callsTo('PowerOffVM_Task').length, 0)
  })

  it('succeeds when the power off is refused because the VM is already off', async function () {
    // the read while waiting, then the one after the refused power off
    const { esxi, vimClient } = await shutdownEsxi({ powerStates: ['poweredOn', 'poweredOff'], powerOffState: 'error' })

    assert.equal(await esxi.shutdown('vm-1', { pollInterval: 1, timeout: 0 }), 'shutdown')
    assert.equal(vimClient.callsTo('PowerOffVM_Task').length, 1)
  })

  it('fails when the power off is refused and the VM is still running', async function () {
    const { esxi } = await shutdownEsxi({
      toolsStatus: 'guestToolsNotRunning',
      powerStates: ['poweredOn'],
      powerOffState: 'error',
    })

    await assert.rejects(esxi.shutdown('vm-1', { pollInterval: 1 }))
  })
})

describe('removeSnapshot', function () {
  it('removes only the snapshot, and consolidates its disks', async function () {
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        RemoveSnapshot_Task: () => startedTask(),
        RetrievePropertiesEx: () => taskInfo('success'),
      },
    })

    await esxi.removeSnapshot('snapshot-1')
    assert.deepEqual(vimClient.callsTo('RemoveSnapshot_Task')[0].args, {
      _this: 'snapshot-1',
      removeChildren: false,
      consolidate: true,
    })
  })
})

describe('enableChangeTracking', function () {
  // `undefined` answers the property as absent, like a VM which has never been tracked
  const trackingEsxi = enabled =>
    connectedEsxi({
      responses: {
        ReconfigVM_Task: () => startedTask(),
        RetrievePropertiesEx: ({ specSet }) => {
          const { pathSet, type } = specSet[0].propSet[0]
          if (type === 'Task') {
            return taskInfo('success')
          }
          return enabled === undefined
            ? { returnval: { objects: [{ obj: moRef('VirtualMachine', 'vm-1'), propSet: [] }] } }
            : propertyOf('VirtualMachine', 'vm-1', pathSet[0], enabled)
        },
      },
    })

  it('turns the tracking on when it is off', async function () {
    const { esxi, vimClient } = await trackingEsxi('false')

    assert.equal(await esxi.enableChangeTracking('vm-1'), true)
    const [{ args }] = vimClient.callsTo('ReconfigVM_Task')
    assert.equal(args._this, 'vm-1')
    assert.deepEqual(args.spec, {
      attributes: { 'xsi:type': 'VirtualMachineConfigSpec' },
      changeTrackingEnabled: true,
    })
  })

  it('turns the tracking on when the VM has never been tracked', async function () {
    const { esxi, vimClient } = await trackingEsxi(undefined)

    assert.equal(await esxi.enableChangeTracking('vm-1'), true)
    assert.equal(vimClient.callsTo('ReconfigVM_Task').length, 1)
  })

  it('does not reconfigure a VM already tracked', async function () {
    const { esxi, vimClient } = await trackingEsxi('true')

    assert.equal(await esxi.enableChangeTracking('vm-1'), false)
    assert.equal(vimClient.callsTo('ReconfigVM_Task').length, 0)
  })
})

describe('tasks', function () {
  it('resolves with the info of the successful task', async function () {
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        PowerOffVM_Task: () => startedTask(),
        RetrievePropertiesEx: () => taskInfo('success'),
      },
    })

    // the info comes back unwrapped, in the same shape as `search`
    assert.deepEqual(await esxi.powerOff('vm-1'), { key: 'task-1', state: 'success' })

    // the property is read on the task itself, no container view is involved
    assert.deepEqual(vimClient.methods, ['PowerOffVM_Task', 'RetrievePropertiesEx'])
    const { specSet } = vimClient.callsTo('RetrievePropertiesEx')[0].args
    assert.deepEqual(specSet[0].objectSet[0].obj, { attributes: { type: 'Task' }, $value: 'task-1' })
    assert.deepEqual(specSet[0].propSet[0].pathSet, ['info'])
  })

  it('fails as soon as the task is in error, with the fault of the host', async function () {
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        PowerOffVM_Task: () => startedTask(),
        RetrievePropertiesEx: () =>
          taskInfo('error', {
            error: {
              attributes: { 'xsi:type': 'LocalizedMethodFault' },
              fault: { attributes: { 'xsi:type': 'InvalidPowerState' } },
              localizedMessage: 'The attempted operation cannot be performed in the current state (Powered off).',
            },
          }),
      },
    })

    await assert.rejects(esxi.powerOff('vm-1'), error => {
      assert.match(error.message, /^PowerOffVM_Task failed: The attempted operation cannot be performed/)
      assert.equal(error.code, 'InvalidPowerState')
      assert.equal(error.vmId, 'vm-1')
      return true
    })

    // a failed task is not polled until the timeout
    assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 1)
  })

  it('falls back to a code of its own when the host names no fault type', async function () {
    const { esxi } = await connectedEsxi({
      responses: {
        PowerOffVM_Task: () => startedTask(),
        RetrievePropertiesEx: () => taskInfo('error', { error: { localizedMessage: 'it did not work' } }),
      },
    })

    await assert.rejects(esxi.powerOff('vm-1'), {
      code: 'TASK_FAILED',
      message: 'PowerOffVM_Task failed: it did not work',
    })
  })

  it('gives up when the task takes longer than its timeout', async function () {
    const { esxi } = await connectedEsxi({
      responses: {
        RemoveAllSnapshots_Task: () => startedTask(),
        RetrievePropertiesEx: () => taskInfo('running'),
      },
    })

    await assert.rejects(esxi.removeAllSnapshots('vm-1', { timeout: 0 }), {
      code: 'TASK_TIMEOUT',
      message: 'RemoveAllSnapshots_Task did not complete within 0s (state: running)',
    })
  })

  it('stops polling when aborted', async function () {
    const controller = new AbortController()
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        CreateSnapshot_Task: () => startedTask(),
        RetrievePropertiesEx: () => {
          controller.abort()
          return taskInfo('running')
        },
      },
    })

    await assert.rejects(esxi.snapshot('vm-1', 'name', 'description', { signal: controller.signal }), {
      name: 'AbortError',
    })
    assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 1)
  })

  it('waits for the completion of a power on', async function () {
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        PowerOnVM_Task: () => startedTask(),
        RetrievePropertiesEx: () => taskInfo('success'),
      },
    })

    await esxi.powerOn('vm-1')

    assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 1)
  })

  it('polls again while the task is running', async function () {
    let polls = 0
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        PowerOffVM_Task: () => startedTask(),
        RetrievePropertiesEx: () => taskInfo(++polls === 1 ? 'running' : 'success'),
      },
    })

    await esxi.powerOff('vm-1')

    assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 2)
  })

  it('keeps polling a task through a transient failure', async function () {
    let polls = 0
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        RemoveAllSnapshots_Task: () => startedTask(),
        RetrievePropertiesEx: () => {
          if (++polls === 1) {
            // the task keeps running on the host, reporting a failure would be a lie
            const error = new Error('socket hang up')
            error.code = 'ECONNRESET'
            throw error
          }
          return taskInfo('success')
        },
      },
    })

    await esxi.removeAllSnapshots('vm-1')

    assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 2)
  })

  it('does not retry a poll which will not succeed', async function () {
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        PowerOffVM_Task: () => startedTask(),
        // the task object is gone
        RetrievePropertiesEx: () => ({}),
      },
    })

    await assert.rejects(esxi.powerOff('vm-1'), { code: 'NO_PROPERTY' })

    assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 1)
  })

  it('reports a method which did not start a task', async function () {
    const { esxi } = await connectedEsxi({ responses: { ResetVM_Task: () => ({}) } })

    await assert.rejects(esxi.reset('vm-1'), {
      code: 'NO_TASK',
      message: 'ResetVM_Task did not return a task',
    })
  })

  it('reports a task which disappeared', async function () {
    const { esxi } = await connectedEsxi({
      responses: {
        PowerOffVM_Task: () => startedTask(),
        // the object is gone: no property is returned
        RetrievePropertiesEx: () => ({}),
      },
    })

    await assert.rejects(esxi.powerOff('vm-1'), { code: 'NO_PROPERTY' })
  })
})

describe('attachDisk / detachDisk', function () {
  const FILE_NAME = '[ds main] other.vm/other.vmdk'
  const scsi = (key, busNumber, extra = {}) => ({
    attributes: { 'xsi:type': 'ParaVirtualSCSIController' },
    key,
    busNumber,
    scsiCtlrUnitNumber: 7,
    ...extra,
  })
  const disk = ({ key, controllerKey, unitNumber, fileName = '[ds main] a.vm/a.vmdk' }) => ({
    attributes: { 'xsi:type': 'VirtualDisk' },
    key,
    controllerKey,
    unitNumber,
    capacityInKB: 1024,
    backing: { attributes: { 'xsi:type': 'VirtualDiskFlatVer2BackingInfo' }, fileName },
  })

  // answers the devices of the VM, which the reconfiguration replaces with `after`
  const reconfigEsxi = async ({ before, after = before }) => {
    let reconfigured = false
    const { esxi, vimClient } = await connectedEsxi({
      responses: {
        ReconfigVM_Task: () => {
          reconfigured = true
          return startedTask()
        },
        RetrievePropertiesEx: ({ specSet }) => {
          const { type } = specSet[0].propSet[0]
          if (type === 'Task') {
            return taskInfo('success')
          }
          return propertyOf('VirtualMachine', 'vm-1', 'config.hardware.device', {
            attributes: { 'xsi:type': 'ArrayOfVirtualDevice' },
            VirtualDevice: reconfigured ? after : before,
          })
        },
      },
    })
    return { esxi, vimClient }
  }

  const deviceChangeOf = vimClient => {
    const [{ args }] = vimClient.callsTo('ReconfigVM_Task')
    assert.equal(args._this, 'vm-1')
    return args.spec.deviceChange[0]
  }

  it('attaches the disk in a mode which never writes to its file, on the first free SCSI unit', async function () {
    const before = [
      scsi(1001, 1),
      scsi(1000, 0),
      disk({ key: 2000, controllerKey: 1000, unitNumber: 0 }),
      disk({ key: 2001, controllerKey: 1000, unitNumber: 1 }),
    ]
    const { esxi, vimClient } = await reconfigEsxi({
      before,
      after: [...before, disk({ key: 2002, controllerKey: 1000, unitNumber: 2, fileName: FILE_NAME })],
    })

    assert.deepEqual(await esxi.attachDisk('vm-1', FILE_NAME), { controllerKey: 1000, deviceKey: 2002, unitNumber: 2 })

    const change = deviceChangeOf(vimClient)
    assert.equal(change.operation, 'add')
    // an existing file is used as is, `create` would make a new one
    assert.equal(change.fileOperation, undefined)
    assert.deepEqual(change.device, {
      attributes: { 'xsi:type': 'VirtualDisk' },
      key: -1,
      backing: {
        attributes: { 'xsi:type': 'VirtualDiskFlatVer2BackingInfo' },
        fileName: FILE_NAME,
        diskMode: 'independent_nonpersistent',
      },
      controllerKey: 1000,
      unitNumber: 2,
      capacityInKB: 0,
    })
    // the schema is a sequence: the order of the elements is the order of the keys
    assert.deepEqual(Object.keys(change.device), [
      'attributes',
      'key',
      'backing',
      'controllerKey',
      'unitNumber',
      'capacityInKB',
    ])
  })

  it('skips the unit of the controller itself', async function () {
    const before = [
      scsi(1000, 0),
      ...[0, 1, 2, 3, 4, 5, 6].map(unitNumber => disk({ key: 2000 + unitNumber, controllerKey: 1000, unitNumber })),
    ]
    const { esxi, vimClient } = await reconfigEsxi({
      before,
      after: [...before, disk({ key: 2008, controllerKey: 1000, unitNumber: 8, fileName: FILE_NAME })],
    })

    assert.equal((await esxi.attachDisk('vm-1', FILE_NAME)).unitNumber, 8)
    assert.equal(deviceChangeOf(vimClient).device.unitNumber, 8)
  })

  it('moves on to the next controller when one is full', async function () {
    const full = Array.from({ length: 16 }, (_, unitNumber) => unitNumber)
      .filter(unitNumber => unitNumber !== 7)
      .map(unitNumber => disk({ key: 2000 + unitNumber, controllerKey: 1000, unitNumber }))
    const before = [scsi(1000, 0), scsi(1001, 1), ...full]
    const { esxi } = await reconfigEsxi({
      before,
      after: [...before, disk({ key: 2100, controllerKey: 1001, unitNumber: 0, fileName: FILE_NAME })],
    })

    assert.deepEqual(await esxi.attachDisk('vm-1', FILE_NAME), { controllerKey: 1001, deviceKey: 2100, unitNumber: 0 })
  })

  it('reports a VM without any free SCSI slot', async function () {
    // an IDE controller is not a candidate
    const { esxi, vimClient } = await reconfigEsxi({
      before: [{ attributes: { 'xsi:type': 'VirtualIDEController' }, key: 200, busNumber: 0 }],
    })

    await assert.rejects(esxi.attachDisk('vm-1', FILE_NAME), { code: 'NO_FREE_SLOT', vmId: 'vm-1' })
    assert.equal(vimClient.callsTo('ReconfigVM_Task').length, 0)
  })

  it('uses the slot named by the caller', async function () {
    const before = [scsi(1000, 0)]
    const { esxi, vimClient } = await reconfigEsxi({
      before,
      after: [...before, disk({ key: 16000, controllerKey: 15000, unitNumber: 3, fileName: FILE_NAME })],
    })

    assert.deepEqual(await esxi.attachDisk('vm-1', FILE_NAME, { controllerKey: 15000, unitNumber: 3 }), {
      controllerKey: 15000,
      deviceKey: 16000,
      unitNumber: 3,
    })
    // the devices are only read once, after the reconfiguration
    assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 2)
  })

  it('refuses half a slot', async function () {
    const { esxi, vimClient } = await reconfigEsxi({ before: [] })

    await assert.rejects(esxi.attachDisk('vm-1', FILE_NAME, { controllerKey: 1000 }), { code: 'INVALID_SLOT' })
    assert.equal(vimClient.calls.length, 0)
  })

  it('fails when the disk is not where it was attached', async function () {
    const before = [scsi(1000, 0)]
    const { esxi } = await reconfigEsxi({
      before,
      after: [...before, disk({ key: 2000, controllerKey: 1000, unitNumber: 0, fileName: '[ds main] else.vmdk' })],
    })

    await assert.rejects(esxi.attachDisk('vm-1', FILE_NAME), { code: 'DISK_NOT_ATTACHED', vmId: 'vm-1' })
  })

  it('detaches a disk without deleting its file', async function () {
    const { esxi, vimClient } = await reconfigEsxi({
      before: [scsi(1000, 0), disk({ key: 2002, controllerKey: 1000, unitNumber: 2, fileName: FILE_NAME })],
    })

    await esxi.detachDisk('vm-1', 2002)

    const change = deviceChangeOf(vimClient)
    assert.equal(change.operation, 'remove')
    // `destroy` would delete the file from the datastore
    assert.equal(change.fileOperation, undefined)
    assert.deepEqual(change.device, {
      attributes: { 'xsi:type': 'VirtualDisk' },
      key: 2002,
      controllerKey: 1000,
      unitNumber: 2,
      capacityInKB: 1024,
    })
  })

  it('refuses to detach a device which is not a disk', async function () {
    const { esxi, vimClient } = await reconfigEsxi({ before: [scsi(1000, 0)] })

    await assert.rejects(esxi.detachDisk('vm-1', 1000), { code: 'NO_SUCH_DISK', vmId: 'vm-1' })
    await assert.rejects(esxi.detachDisk('vm-1', 4242), { code: 'NO_SUCH_DISK' })
    assert.equal(vimClient.callsTo('ReconfigVM_Task').length, 0)
  })
})

describe('checkDiskAttachable', function () {
  const FILE_NAME = '[ds main] other.vm/other.vmdk'

  const mount = (hostId, { mounted = true, accessible = true, inaccessibleReason } = {}) => ({
    attributes: { 'xsi:type': 'DatastoreHostMount' },
    key: moRef('HostSystem', hostId),
    mountInfo: { accessMode: 'readWrite', mounted, accessible, inaccessibleReason },
  })

  const checkEsxi = async ({
    summary = { accessible: true, multipleHostAccess: true, type: 'vsan' },
    mounts = [mount('host-1'), mount('host-2')],
  } = {}) => {
    const properties = {
      'VirtualMachine:vm-1:runtime.host': moRef('HostSystem', 'host-2'),
      'Datastore:datastore-11:summary': { attributes: { 'xsi:type': 'DatastoreSummary' }, ...summary },
      'Datastore:datastore-11:host': {
        attributes: { 'xsi:type': 'ArrayOfDatastoreHostMount' },
        DatastoreHostMount: mounts,
      },
    }
    const fetched = []
    const { esxi, vimClient } = await connectedEsxi({
      // the file is never read, it could take a lock of its own
      fetch: async url => {
        fetched.push(url)
        return response({ status: 500 })
      },
      responses: {
        RetrievePropertiesEx: ({ specSet }) => {
          const { type, pathSet } = specSet[0].propSet[0]
          const id = specSet[0].objectSet[0].obj.$value
          return propertyOf(type, id, pathSet[0], properties[`${type}:${id}:${pathSet[0]}`])
        },
      },
    })
    return { esxi, fetched, vimClient }
  }

  it('accepts a disk on a datastore the host of the VM mounts', async function () {
    const { esxi, fetched } = await checkEsxi()

    assert.deepEqual(await esxi.checkDiskAttachable('vm-1', FILE_NAME), {
      attachable: true,
      datastoreType: 'vsan',
      shared: true,
    })
    assert.equal(fetched.length, 0)
  })

  it('reads the booleans whether the SOAP library converted them or not', async function () {
    const { esxi } = await checkEsxi({
      summary: { accessible: 'true', multipleHostAccess: 'false', type: 'VMFS' },
      mounts: [mount('host-2', { mounted: 'true', accessible: 'true' })],
    })

    assert.deepEqual(await esxi.checkDiskAttachable('vm-1', FILE_NAME), {
      attachable: true,
      datastoreType: 'VMFS',
      shared: false,
    })
  })

  it('refuses a local datastore of another host', async function () {
    const { esxi, fetched } = await checkEsxi({
      summary: { accessible: true, multipleHostAccess: false, type: 'VMFS' },
      mounts: mount('host-1'),
    })

    assert.deepEqual(await esxi.checkDiskAttachable('vm-1', FILE_NAME), {
      attachable: false,
      code: 'DATASTORE_NOT_MOUNTED',
      reason: 'the host host-2 of the VM vm-1 does not mount the datastore ds main',
      datastoreType: 'VMFS',
      shared: false,
    })
    assert.equal(fetched.length, 0)
  })

  it('refuses a datastore the host of the VM cannot reach', async function () {
    const { esxi } = await checkEsxi({
      summary: { accessible: true, multipleHostAccess: true, type: 'NFS' },
      mounts: [mount('host-1'), mount('host-2', { accessible: false, inaccessibleReason: 'AllPathsDown_Start' })],
    })

    const result = await esxi.checkDiskAttachable('vm-1', FILE_NAME)
    assert.equal(result.code, 'DATASTORE_NOT_MOUNTED')
    assert.match(result.reason, /AllPathsDown_Start$/)
  })

  it('refuses an inaccessible datastore', async function () {
    const { esxi } = await checkEsxi({
      summary: { accessible: false, inaccessibleReason: 'lost', multipleHostAccess: true, type: 'NFS' },
    })

    const result = await esxi.checkDiskAttachable('vm-1', FILE_NAME)
    assert.equal(result.attachable, false)
    assert.equal(result.code, 'DATASTORE_INACCESSIBLE')
  })

  it('throws when the host cannot be asked, instead of answering about the disk', async function () {
    const { esxi, vimClient } = await checkEsxi()
    vimClient.responses.RetrievePropertiesEx = () => {
      throw Object.assign(new Error('connection reset'), { code: 'ECONNRESET' })
    }

    await assert.rejects(esxi.checkDiskAttachable('vm-1', FILE_NAME), { code: 'ECONNRESET' })
  })

  it('throws on a path it cannot place, without asking the host', async function () {
    // the paths come from the inventory: answering "not attachable" would hide a bug or a stale inventory
    const { esxi, vimClient } = await checkEsxi()

    await assert.rejects(esxi.checkDiskAttachable('vm-1', '[nope] a.vmdk'), {
      code: 'DATASTORE_NOT_FOUND',
      dataStore: 'nope',
      dataStores: ['ds main', 'ds2', 'ds3'],
      filePath: '[nope] a.vmdk',
    })
    await assert.rejects(esxi.checkDiskAttachable('vm-1', 'a.vmdk'), { code: 'INVALID_PATH', filePath: 'a.vmdk' })
    assert.equal(vimClient.calls.length, 0)
  })
})

describe('listHostsAbleToAttach', function () {
  const mount = (hostId, { mounted = true, accessible = true } = {}) => ({
    key: moRef('HostSystem', hostId),
    mountInfo: { mounted, accessible },
  })
  const SHARED = { accessible: true, multipleHostAccess: true, type: 'vsan' }

  // `ds main` is datastore-11, `ds2` datastore-12 and `ds3` datastore-21
  const hostsEsxi = async datastores => {
    const fetched = []
    const { esxi, vimClient } = await connectedEsxi({
      fetch: async url => {
        fetched.push(url)
        return response({ status: 500 })
      },
      responses: {
        RetrievePropertiesEx: ({ specSet }) => {
          const { type, pathSet } = specSet[0].propSet[0]
          const id = specSet[0].objectSet[0].obj.$value
          if (type === 'HostSystem') {
            return page([
              { obj: moRef('HostSystem', 'host-1'), propSet: [{ name: 'name', val: 'esxi-1' }] },
              { obj: moRef('HostSystem', 'host-2'), propSet: [{ name: 'name', val: 'esxi-2' }] },
            ])
          }
          const { summary = SHARED, mounts } = datastores[id]
          const val = pathSet[0] === 'summary' ? summary : { DatastoreHostMount: mounts }
          return propertyOf(type, id, pathSet[0], val)
        },
      },
    })
    return { esxi, fetched, vimClient }
  }

  it('keeps the hosts which reach the datastore of every disk', async function () {
    const { esxi, fetched, vimClient } = await hostsEsxi({
      'datastore-11': { mounts: [mount('host-1'), mount('host-2'), mount('host-3')] },
      // a local datastore of host-2
      'datastore-12': { summary: { ...SHARED, multipleHostAccess: false }, mounts: mount('host-2') },
    })

    assert.deepEqual(
      await esxi.listHostsAbleToAttach([
        '[ds main] a.vm/a.vmdk',
        '[ds2] b.vm/b.vmdk',
        // a second disk on the same datastore
        '[ds main] a.vm/a_1.vmdk',
      ]),
      ['host-2']
    )
    // each datastore is asked once, its summary and its mounts
    assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 4)
    // the files are never read, it could take a lock of their own
    assert.equal(fetched.length, 0)
  })

  it('leaves out a host which mounts a datastore but cannot reach it', async function () {
    const { esxi } = await hostsEsxi({
      'datastore-11': {
        mounts: [mount('host-1', { accessible: false }), mount('host-2'), mount('host-3', { mounted: 'false' })],
      },
    })

    assert.deepEqual(await esxi.listHostsAbleToAttach(['[ds main] a.vm/a.vmdk']), ['host-2'])
  })

  it('answers no host when a datastore is not accessible', async function () {
    const { esxi } = await hostsEsxi({
      'datastore-11': { mounts: [mount('host-1')] },
      'datastore-21': { summary: { ...SHARED, accessible: 'false' }, mounts: [mount('host-1')] },
    })

    assert.deepEqual(await esxi.listHostsAbleToAttach(['[ds main] a.vmdk', '[ds3] b.vmdk']), [])
  })

  it('answers no host when no host reaches all the datastores', async function () {
    const { esxi } = await hostsEsxi({
      'datastore-11': { mounts: [mount('host-1')] },
      'datastore-12': { mounts: [mount('host-2')] },
    })

    assert.deepEqual(await esxi.listHostsAbleToAttach(['[ds main] a.vmdk', '[ds2] b.vmdk']), [])
  })

  it('answers every host when there is no disk', async function () {
    const { esxi } = await hostsEsxi({})

    assert.deepEqual(await esxi.listHostsAbleToAttach([]), ['host-1', 'host-2'])
  })

  it('throws on a path it cannot place, without asking the host', async function () {
    const { esxi, vimClient } = await hostsEsxi({})

    await assert.rejects(esxi.listHostsAbleToAttach(['[ds main] a.vmdk', 'a.vmdk']), { code: 'INVALID_PATH' })
    await assert.rejects(esxi.listHostsAbleToAttach(['[nope] a.vmdk']), { code: 'DATASTORE_NOT_FOUND' })
    assert.equal(vimClient.calls.length, 0)
  })
})

describe('getAllVmMetadata', function () {
  const vm = (id, propSet) => ({ obj: moRef('VirtualMachine', id), propSet })

  const CONFIG = {
    name: 'config',
    val: { attributes: {}, name: 'a vm', firmware: 'efi', hardware: { memoryMB: '2048', numCPU: '2' } },
  }
  const STORAGE = {
    name: 'storage',
    val: { attributes: {}, perDatastoreUsage: { committed: '1024', uncommitted: '2048' } },
  }
  const RUNTIME = { name: 'runtime', val: { attributes: {}, powerState: 'poweredOn' } }

  it('reports the VMs of the host', async function () {
    const { esxi } = await connectedEsxi({
      responses: { RetrievePropertiesEx: () => page([vm('vm-1', [CONFIG, STORAGE, RUNTIME])]) },
    })

    assert.deepEqual(await esxi.getAllVmMetadata(), [
      {
        id: 'vm-1',
        hasAllExtentsListed: true,
        nameLabel: 'a vm',
        memory: 2048 * 1024 * 1024,
        nCpus: 2,
        guestToolsInstalled: false,
        firmware: 'uefi',
        powerState: 'poweredOn',
        storage: { used: 1024, free: 2048 },
      },
    ])
  })

  it('ignores a VM whose properties are incomplete instead of failing the listing', async function () {
    const { esxi } = await connectedEsxi({
      responses: {
        RetrievePropertiesEx: () =>
          page([
            // a VM being created has no readable runtime
            vm('vm-1', [CONFIG, STORAGE]),
            vm('vm-2', [CONFIG, STORAGE, RUNTIME]),
          ]),
      },
    })

    assert.deepEqual(
      (await esxi.getAllVmMetadata()).map(({ id }) => id),
      ['vm-2']
    )
  })

  it('ignores a VM whose config is reported without its hardware', async function () {
    // a VM being created: `config` is there, `config.hardware` is not yet
    const { esxi } = await connectedEsxi({
      responses: {
        RetrievePropertiesEx: () =>
          page([
            vm('vm-1', [{ name: 'config', val: { attributes: {}, name: 'new vm' } }, STORAGE, RUNTIME]),
            vm('vm-2', [CONFIG, STORAGE, RUNTIME]),
          ]),
      },
    })

    assert.deepEqual(
      (await esxi.getAllVmMetadata()).map(({ id }) => id),
      ['vm-2']
    )
  })

  it('ignores a VM whose runtime is reported without its power state', async function () {
    const { esxi } = await connectedEsxi({
      responses: {
        RetrievePropertiesEx: () =>
          page([vm('vm-1', [CONFIG, STORAGE, { name: 'runtime', val: { attributes: {}, host: 'host-1' } }])]),
      },
    })

    assert.deepEqual(await esxi.getAllVmMetadata(), [])
  })

  it('detects a disk whose extent is not listed', async function () {
    const layoutEx = files => ({ name: 'layoutEx', val: { attributes: {}, ...files } })
    const { esxi } = await connectedEsxi({
      responses: {
        RetrievePropertiesEx: () =>
          page([
            vm('vm-1', [
              CONFIG,
              STORAGE,
              RUNTIME,
              // a single chain and a single file are not wrapped in arrays
              layoutEx({
                disk: { chain: { fileKey: ['1', '2'] } },
                file: { key: '2', type: 'diskDescriptor' },
              }),
            ]),
          ]),
      },
    })

    assert.equal((await esxi.getAllVmMetadata())[0].hasAllExtentsListed, false)
  })
})

describe('getTransferableVmMetadata', function () {
  const VMX = `config.version = "8"
scsi0.present = "TRUE"
scsi0.virtualDev = "lsilogic"
scsi0:1.present = "TRUE"
scsi0:1.deviceType = "scsi-hardDisk"
scsi0:1.fileName = "vm-000001.vmdk"
ide0:0.present = "TRUE"
ide0:0.deviceType = "cdrom-image"
ethernet0.present = "TRUE"
ethernet0.networkName = "VM Network"
ethernet0.addressType = "generated"
ethernet0.generatedAddress = "00:0c:29:00:00:01"
`

  const DESCRIPTOR = `# Disk DescriptorFile
version=1
CID=d7980f7a
parentCID=ffffffff
createType="vmfs"

RW 67108864 VMFS "vm-000001-flat.vmdk"
`

  const VMXNET3 = {
    attributes: { 'xsi:type': 'VirtualVmxnet3' },
    key: '4000',
    deviceInfo: { label: 'Network adapter 1' },
    macAddress: '00:0c:29:00:00:01',
    addressType: 'generated',
    backing: { network: moRef('Network', 'network-13') },
    slotInfo: { pciSlotNumber: '192' },
  }

  const E1000E = {
    attributes: { 'xsi:type': 'VirtualE1000e' },
    key: '4001',
    deviceInfo: { label: 'Network adapter 2' },
    macAddress: '00:50:56:00:00:02',
    addressType: 'manual',
  }

  // in the whole `config`, the devices are the repeated `device` elements of the hardware: the
  // `ArrayOfVirtualDevice` holding `VirtualDevice` elements is only the value of
  // `config.hardware.device` read on its own
  const config = (vmPathName, device) => ({
    attributes: { 'xsi:type': 'VirtualMachineConfigInfo' },
    name: 'a vm',
    guestId: 'ubuntu64Guest',
    guestFullName: 'Ubuntu Linux (64-bit)',
    firmware: 'efi',
    bootOptions: { efiSecureBootEnabled: 'true' },
    files: { vmPathName },
    hardware: { memoryMB: '2048', numCPU: '2', device },
  })

  const RUNTIME = { attributes: { 'xsi:type': 'VirtualMachineRuntimeInfo' }, powerState: 'poweredOn' }

  const GUEST_NET = {
    attributes: { 'xsi:type': 'ArrayOfGuestNicInfo' },
    GuestNicInfo: { macAddress: '00:0c:29:00:00:01', deviceConfigId: '4000', ipAddress: '10.0.0.5' },
  }

  const DATASTORE_SUMMARIES = [
    {
      obj: moRef('Datastore', 'datastore-11'),
      propSet: [{ name: 'summary', val: { attributes: {}, name: 'ds main', url: '/vmfs/volumes/uuid-1' } }],
    },
  ]

  /**
   * @param {object} [options]
   * @param {string} [options.vmPathName] - `files.vmPathName` reported for the VM
   * @param {string} [options.vmsd] - content of the vmsd of the VM, which has none by default
   * @param {number} [options.vmsdStatus] - status of the response to the vmsd request
   * @param {object | object[]} [options.device] - `hardware.device` of the config of the VM
   * @param {object | null} [options.guestNet] - `guest.net` of the VM, null when the guest does not report it
   * @param {string} [options.vmx] - content of the vmx of the VM
   */
  const transferableEsxi = async ({
    vmx = VMX,
    vmPathName = '[ds main] a.vm/a.vm.vmx',
    vmsd,
    vmsdStatus = vmsd === undefined ? 404 : 200,
    device = [VMXNET3, E1000E],
    guestNet = GUEST_NET,
    datastoreSummaries = DATASTORE_SUMMARIES,
  } = {}) => {
    const requested = []
    const { esxi } = await connectedEsxi({
      responses: {
        // every property is read through the property collector, only the files are downloaded
        RetrievePropertiesEx: ({ specSet }) => {
          const { pathSet, type } = specSet[0].propSet[0]
          if (type === 'Datastore') {
            return page(datastoreSummaries)
          }
          if (type !== 'VirtualMachine') {
            return page(DATACENTERS)
          }
          if (pathSet[0] === 'guest.net') {
            // vSphere leaves an unset property out of the answer
            return guestNet === null
              ? { returnval: { objects: [{ obj: moRef('VirtualMachine', 'vm-1') }] } }
              : propertyOf('VirtualMachine', 'vm-1', 'guest.net', guestNet)
          }
          return pathSet[0] === 'runtime'
            ? propertyOf('VirtualMachine', 'vm-1', 'runtime', RUNTIME)
            : propertyOf('VirtualMachine', 'vm-1', 'config', config(vmPathName, device))
        },
      },
      fetch: async (url, options) => {
        const path = url.pathname
        requested.push(path)
        if (path.endsWith('.vmx')) {
          return response({ body: vmx })
        }
        if (path.endsWith('.vmsd')) {
          return response({ status: vmsdStatus, statusText: 'Not Found', body: vmsd ?? '' })
        }
        return response({ body: DESCRIPTOR })
      },
    })
    return { esxi, requested }
  }

  it('labels a disk with its own channel index', async function () {
    const { esxi } = await transferableEsxi()

    const { disks } = await esxi.getTransferableVmMetadata('vm-1')

    assert.equal(disks.length, 1)
    // the channel holds no scsi0:0, the disk used to be labelled as such
    assert.equal(disks[0].node, 'scsi0:1')
    assert.equal(disks[0].datastore, 'ds main')
    assert.equal(disks[0].diskPath, 'a.vm/vm-000001.vmdk')
  })

  it('gives each disk the url of its datastore, which survives a rename', async function () {
    const { esxi } = await transferableEsxi()

    const { disks } = await esxi.getTransferableVmMetadata('vm-1')

    assert.equal(disks[0].datastoreUrl, '/vmfs/volumes/uuid-1')
  })

  it('reads the url from the datastore its name resolves to, when two datacenters share the name', async function () {
    // the id and the datacenter of a name are those of the last datastore listed with it
    const { esxi } = await transferableEsxi({
      datastoreSummaries: [
        ...DATASTORE_SUMMARIES,
        {
          obj: moRef('Datastore', 'datastore-12'),
          propSet: [{ name: 'summary', val: { attributes: {}, name: 'ds main', url: '/vmfs/volumes/uuid-2' } }],
        },
      ],
    })

    const { disks } = await esxi.getTransferableVmMetadata('vm-1')

    assert.equal(disks[0].datastoreUrl, '/vmfs/volumes/uuid-2')
  })
  it('reads the keys of the vmx case-insensitively', async function () {
    // as written by Veeam replicas: the cdrom used to be read as a disk named `undefined`
    const { esxi, requested } = await transferableEsxi({
      vmx: `scsi0.present = "TRUE"
scsi0:0.deviceType = "scsi-hardDisk"
scsi0:0.fileName = "vm-000001.vmdk"
scsi0:0.present = "TRUE"
ide0:0.devicetype = "atapi-cdrom"
ide0:0.filename = "emptyBackingString"
ide0:0.present = "TRUE"
ide1:0.devicetype = "cdrom-image"
ide1:0.fileName = "iso.iso"
ide1:0.present = "TRUE"
sata0:0.filename = "sata.vmdk"
sata0:0.present = "TRUE"
sata0:1.deviceType = "sata-hardDisk"
sata0:1.fileName = "removed.vmdk"
sata0:1.present = "FALSE"
sata0:2.present = "TRUE"
`,
    })

    const { cdrom, disks } = await esxi.getTransferableVmMetadata('vm-1')

    assert.equal(cdrom, true)
    assert.deepEqual(
      disks.map(({ node, diskPath }) => ({ node, diskPath })),
      [
        { node: 'scsi0:0', diskPath: 'a.vm/vm-000001.vmdk' },
        // an ide or sata disk may have no device type
        { node: 'sata0:0', diskPath: 'a.vm/sata.vmdk' },
      ]
    )
    assert.deepEqual(
      requested.filter(path => !path.endsWith('.vmx') && !path.endsWith('.vmsd')),
      ['/folder/a.vm/vm-000001.vmdk', '/folder/a.vm/sata.vmdk']
    )
  })

  it('lists the disks attached to an NVMe controller', async function () {
    // they used to be skipped: the VM was imported without them, or with the content of its last snapshot only
    const { esxi, requested } = await transferableEsxi({
      vmx: `nvme0.present = "TRUE"
nvme0.pciSlotNumber = "224"
nvme0:0.fileName = "vm-000001.vmdk"
nvme0:0.present = "TRUE"
nvme0:1.fileName = "removed.vmdk"
nvme0:1.present = "FALSE"
`,
    })

    const { disks } = await esxi.getTransferableVmMetadata('vm-1')

    assert.deepEqual(
      disks.map(({ node, diskPath }) => ({ node, diskPath })),
      [{ node: 'nvme0:0', diskPath: 'a.vm/vm-000001.vmdk' }]
    )
    assert.deepEqual(
      requested.filter(path => !path.endsWith('.vmx') && !path.endsWith('.vmsd')),
      ['/folder/a.vm/vm-000001.vmdk']
    )
  })

  it('gives an NVMe disk the node its snapshots have', async function () {
    // the chains are built by node: the active disk has to carry the one the vmsd gives to its snapshot
    const { esxi } = await transferableEsxi({
      vmx: `nvme0.present = "TRUE"
nvme0:0.fileName = "vm-000001.vmdk"
nvme0:0.present = "TRUE"
`,
      vmsd: `.encoding = "UTF-8"
snapshot.lastUID = "1"
snapshot.current = "1"
snapshot0.uid = "1"
snapshot0.filename = "vm-Snapshot1.vmsn"
snapshot0.displayName = "before"
snapshot0.numDisks = "1"
snapshot0.disk0.fileName = "vm.vmdk"
snapshot0.disk0.node = "nvme0:0"
snapshot.numSnapshots = "1"
`,
    })

    const { disks, snapshots } = await esxi.getTransferableVmMetadata('vm-1')

    assert.deepEqual(
      disks.map(({ node, diskPath }) => ({ node, diskPath })),
      [{ node: 'nvme0:0', diskPath: 'a.vm/vm-000001.vmdk' }]
    )
    assert.deepEqual(
      snapshots.snapshots[0].disks.map(({ node, diskPath }) => ({ node, diskPath })),
      [{ node: 'nvme0:0', diskPath: 'a.vm/vm.vmdk' }]
    )
  })

  it('unwraps every value of the config', async function () {
    const { esxi } = await transferableEsxi()

    const metadata = await esxi.getTransferableVmMetadata('vm-1')

    assert.equal(metadata.name_label, 'a vm')
    assert.equal(metadata.guestId, 'ubuntu64Guest')
    // used to be returned as a one element array
    assert.equal(metadata.guestFullName, 'Ubuntu Linux (64-bit)')
    assert.equal(metadata.firmware, 'uefi')
    assert.equal(metadata.secureBoot, true)
    assert.equal(metadata.powerState, 'poweredOn')
    assert.equal(metadata.memory, 2048 * 1024 * 1024)
    assert.equal(metadata.nCpus, 2)
    assert.equal(metadata.cdrom, true)
    assert.deepEqual(metadata.guestNics, [{ key: '4000', macAddress: '00:0c:29:00:00:01', addresses: ['10.0.0.5'] }])
    assert.deepEqual(metadata.networks, [
      {
        key: '4000',
        label: 'Network adapter 1',
        macAddress: '00:0c:29:00:00:01',
        isGenerated: true,
        network: 'network-13',
        pciSlotNumber: 192,
      },
      // a MAC set by hand is not in the vmx as a generated one: it used to be lost
      {
        key: '4001',
        label: 'Network adapter 2',
        macAddress: '00:50:56:00:00:02',
        isGenerated: false,
        network: undefined,
        pciSlotNumber: undefined,
      },
    ])
  })

  it('reads the card of a VM with a single device', async function () {
    // the SOAP library returns a lone element as the element itself
    const { esxi } = await transferableEsxi({ device: VMXNET3 })

    const { networks } = await esxi.getTransferableVmMetadata('vm-1')

    assert.deepEqual(
      networks.map(({ key, macAddress }) => ({ key, macAddress })),
      [{ key: '4000', macAddress: '00:0c:29:00:00:01' }]
    )
  })

  it('reports no guest network card when the guest runs without the tools', async function () {
    const { esxi } = await transferableEsxi({ guestNet: null })

    assert.deepEqual((await esxi.getTransferableVmMetadata('vm-1')).guestNics, [])
  })

  it('treats a missing vmsd as a VM without snapshot', async function () {
    const { esxi } = await transferableEsxi()

    assert.equal((await esxi.getTransferableVmMetadata('vm-1')).snapshots, undefined)
  })

  it('reports a vmx path it cannot parse', async function () {
    // destructuring the null match used to throw a TypeError naming nothing
    const { esxi } = await transferableEsxi({ vmPathName: 'a.vm/a.vm.vmx' })

    await assert.rejects(esxi.getTransferableVmMetadata('vm-1'), {
      code: 'BAD_VMX_PATH',
      message: "can't parse the path of the vmx of the VM vm-1: a.vm/a.vm.vmx",
      vmId: 'vm-1',
    })
  })

  it('does not report an unreadable vmsd as a VM without snapshot', async function () {
    // silently transferring a full disk instead of a delta is worse than failing
    const { esxi } = await transferableEsxi({ vmsdStatus: 403 })

    await assert.rejects(esxi.getTransferableVmMetadata('vm-1'), { message: /^403 / })
  })
})

describe('keepAlive', function () {
  it('touches the session with the cheapest call there is', async function () {
    const { esxi, vimClient } = await connectedEsxi({
      responses: { CurrentTime: () => ({ returnval: new Date(0) }) },
    })

    await esxi.keepAlive()

    // reading the whole `config` of a VM used to be the keep-alive
    assert.deepEqual(vimClient.methods, ['CurrentTime'])
    assert.deepEqual(vimClient.callsTo('CurrentTime')[0].args, { _this: 'ServiceInstance' })
  })
})

describe('getDataMap', function () {
  const BLOCK_LENGTH = 4096 * 512

  const DELTA_DESCRIPTOR = `# Disk DescriptorFile
version=1
CID=d7980f7a
parentCID=aaaaaaaa
createType="vmfsSparse"
parentFileNameHint="vm.vmdk"

RW 16384 VMFSSPARSE "vm-000001-delta.vmdk"
`

  const cowdExtent = ({ allocated = [0, 2], numGdEntries = 4 } = {}) => {
    const header = Buffer.alloc(2048)
    header.write('COWD', 0, 'ascii')
    header.writeUInt32LE(1, 4) // version
    header.writeUInt32LE(3, 8) // flags
    header.writeUInt32LE((numGdEntries * BLOCK_LENGTH) / 512, 12) // capacity in sectors
    header.writeUInt32LE(1, 16) // one sector per grain
    header.writeUInt32LE(4, 20) // the grain directory follows the header
    header.writeUInt32LE(numGdEntries, 24)

    const grainDirectory = Buffer.alloc(numGdEntries * 4)
    for (const index of allocated) {
      // the sector of the grain table of the block, whatever it is
      grainDirectory.writeUInt32LE(8 + index, index * 4)
    }
    return { grainDirectory, header }
  }

  it('falls back to reading the metadata of a COWD delta', async function () {
    const { grainDirectory, header } = cowdExtent()
    const ranges = []

    const { esxi } = await connectedEsxi({
      fetch: async (url, options) => {
        ranges.push([url.pathname, options.headers.Range])
        if (url.pathname.endsWith('-delta.vmdk')) {
          // the extent: its header, then its grain directory
          return response({ status: 206, body: options.headers.Range === 'bytes=0-2047' ? header : grainDirectory })
        }
        return response({ status: 206, body: DELTA_DESCRIPTOR })
      },
    })

    const dataMap = await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', {
      baseDiskPath: 'a.vm/vm.vmdk',
    })

    assert.deepEqual(dataMap, [
      { offset: 0, length: BLOCK_LENGTH, type: 0 },
      { offset: 2 * BLOCK_LENGTH, length: BLOCK_LENGTH, type: 0 },
    ])

    // an HTTP range is inclusive: these used to ask for one byte too many, three times
    assert.deepEqual(ranges, [
      ['/folder/a.vm/vm-000001.vmdk', 'bytes=0-4095'],
      ['/folder/a.vm/vm-000001-delta.vmdk', 'bytes=0-2047'],
      ['/folder/a.vm/vm-000001-delta.vmdk', 'bytes=2048-2063'],
    ])
  })

  it('reports a delta which is not COWD with a code instead of an assertion', async function () {
    const { header } = cowdExtent()
    header.write('SESp', 0, 'ascii')

    const { esxi } = await connectedEsxi({
      fetch: async url =>
        response({ status: 206, body: url.pathname.endsWith('-delta.vmdk') ? header : DELTA_DESCRIPTOR }),
    })

    await assert.rejects(esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { baseDiskPath: 'a.vm/vm.vmdk' }), {
      code: 'NO_DATA_MAP',
    })
  })

  // the change tracking of the host answers a delta without exporting the disk at all
  describe('from the change tracking', function () {
    const CAPACITY = 16 * 1024 * 1024 * 1024
    const ACTIVE = '[ds main] a.vm/vm-000001.vmdk'
    const BASE = '[ds main] a.vm/vm.vmdk'
    const CHANGE_ID = '52 e3 b3 e3 20 78 92 1c-c0 52 92 c9 d7 e8 54 3e/2'

    const virtualDisk = ({ backing, key = 2000 }) => ({
      attributes: { 'xsi:type': 'VirtualDisk' },
      key,
      capacityInKB: CAPACITY / 1024,
      backing,
    })

    // a VM whose active disk is `ACTIVE`, snapshotted while it was using `BASE`
    const cbtResponses = ({
      changedArea = [{ start: 0, length: 65536 }],
      changeId = CHANGE_ID,
      powerState = 'poweredOff',
      queryChangedDiskAreas,
    } = {}) => {
      const properties = {
        'VirtualMachine:config.hardware.device': {
          attributes: { 'xsi:type': 'ArrayOfVirtualDevice' },
          VirtualDevice: [
            // a controller, which is a device but not a disk
            { attributes: { 'xsi:type': 'VirtualLsiLogicController' }, key: 1000 },
            virtualDisk({ backing: { fileName: ACTIVE, parent: { fileName: BASE } } }),
          ],
        },
        'VirtualMachine:runtime.powerState': { $value: powerState },
        'VirtualMachine:snapshot': {
          currentSnapshot: moRef('VirtualMachineSnapshot', 'snapshot-2'),
          rootSnapshotList: [
            {
              snapshot: moRef('VirtualMachineSnapshot', 'snapshot-1'),
              // the tree is walked, the disk of a child can be the one which was imported
              childSnapshotList: [{ snapshot: moRef('VirtualMachineSnapshot', 'snapshot-2') }],
            },
          ],
        },
        // the snapshot holds the disks as they were when it was taken: `BASE`, and its changeId
        'VirtualMachineSnapshot:snapshot-1:config.hardware.device': {
          VirtualDevice: [virtualDisk({ backing: { fileName: '[ds main] a.vm/other.vmdk' } })],
        },
        'VirtualMachineSnapshot:snapshot-2:config.hardware.device': {
          // `null` stands for a disk which was not tracked when it was snapshotted: it carries no
          // changeId at all
          VirtualDevice: [
            virtualDisk({ backing: changeId === null ? { fileName: BASE } : { changeId, fileName: BASE } }),
          ],
        },
      }

      return {
        RetrievePropertiesEx: ({ specSet }) => {
          const { type, pathSet } = specSet[0].propSet[0]
          const id = specSet[0].objectSet[0].obj.$value
          const val = properties[`${type}:${id}:${pathSet[0]}`] ?? properties[`${type}:${pathSet[0]}`]
          if (val === undefined) {
            // a property the object does not carry is simply absent from the answer
            return page([{ obj: moRef(type, id), propSet: [] }])
          }
          return page([{ obj: moRef(type, id), propSet: [{ name: pathSet[0], val }] }])
        },
        QueryChangedDiskAreas:
          queryChangedDiskAreas ?? (() => ({ returnval: { startOffset: 0, length: CAPACITY, changedArea } })),
      }
    }

    const cbtEsxi = async options => {
      const { esxi, vimClient } = await connectedEsxi({
        responses: cbtResponses(options),
        // both fallbacks fail fast: what a CBT test asserts on is what the host was asked, and a
        // fallback which reaches the network would answer with a DNS failure a few seconds later
        fetch: async () => response({ status: 206, body: 'not a vmdk descriptor' }),
      })
      // the metadata reading must never be reached by a successful CBT query
      return { esxi, vimClient }
    }

    it('asks the host for the blocks changed since the disk which was already imported', async function () {
      const { esxi, vimClient } = await cbtEsxi({
        changedArea: [
          { start: 0, length: 65536 },
          { start: 3 * 65536, length: 2 * 65536 },
        ],
      })

      const dataMap = await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', {
        baseDiskPath: 'a.vm/vm.vmdk',
      })

      assert.deepEqual(dataMap, [
        { offset: 0, length: 65536, type: 0 },
        { offset: 3 * 65536, length: 2 * 65536, type: 0 },
      ])

      const queries = vimClient.callsTo('QueryChangedDiskAreas')
      assert.equal(queries.length, 1)
      // the deviceKey is resolved from the file the caller already names, and the changeId from
      // the snapshot which was using the disk of the previous import
      assert.deepEqual(queries[0].args, {
        _this: 'vm-1',
        deviceKey: 2000,
        startOffset: 0,
        changeId: CHANGE_ID,
      })
    })

    it('names the snapshot to read when the VM is running', async function () {
      const { esxi, vimClient } = await cbtEsxi({ powerState: 'poweredOn' })

      await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { baseDiskPath: 'a.vm/vm.vmdk' })

      // without it the host answers the same FileFault as a disk which is not tracked at all
      assert.deepEqual(Object.keys(vimClient.callsTo('QueryChangedDiskAreas')[0].args), [
        '_this',
        'snapshot',
        'deviceKey',
        'startOffset',
        'changeId',
      ])
      assert.deepEqual(
        vimClient.callsTo('QueryChangedDiskAreas')[0].args.snapshot,
        moRef('VirtualMachineSnapshot', 'snapshot-2')
      )
    })

    it('asks again until the answers cover the whole disk', async function () {
      const half = CAPACITY / 2
      const { esxi, vimClient } = await cbtEsxi({
        queryChangedDiskAreas: ({ startOffset }) => ({
          returnval: {
            startOffset,
            length: half,
            changedArea: [{ start: startOffset, length: 65536 }],
          },
        }),
      })

      const dataMap = await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', {
        baseDiskPath: 'a.vm/vm.vmdk',
      })

      assert.equal(vimClient.callsTo('QueryChangedDiskAreas').length, 2)
      assert.deepEqual(
        vimClient.callsTo('QueryChangedDiskAreas').map(({ args }) => args.startOffset),
        [0, half]
      )
      assert.deepEqual(dataMap, [
        { offset: 0, length: 65536, type: 0 },
        { offset: half, length: 65536, type: 0 },
      ])
    })

    it('reports a disk which did not change as an empty map, not as a failure', async function () {
      // a delta of nothing is a legitimate answer: falling back here would read the whole disk
      const { esxi, vimClient } = await cbtEsxi({ changedArea: [] })

      assert.deepEqual(
        await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { baseDiskPath: 'a.vm/vm.vmdk' }),
        []
      )
      assert.equal(vimClient.callsTo('QueryChangedDiskAreas').length, 1)
    })

    it('falls back when no snapshot recorded a changeId for the disk of the previous import', async function () {
      const { esxi, vimClient } = await cbtEsxi({ changeId: null })

      // the metadata reading, which has nothing to read from the fake responses
      await assert.rejects(
        esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { baseDiskPath: 'a.vm/vm.vmdk' }),
        { code: 'NO_DATA_MAP' }
      )
      // the host was never asked: without a changeId there is nothing to ask
      assert.equal(vimClient.callsTo('QueryChangedDiskAreas').length, 0)
    })

    it('asks for every used block of the chain when there is nothing to compare to', async function () {
      const { esxi, vimClient } = await cbtEsxi()

      const dataMap = await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk')

      assert.deepEqual(dataMap, [{ offset: 0, length: 65536, type: 0 }])
      // the tracking of a disk is seeded from its parent when a snapshot is taken, so this is the
      // whole chain, not only the link being written
      assert.equal(vimClient.callsTo('QueryChangedDiskAreas')[0].args.changeId, '*')
    })

    it('names the snapshot which holds the state being read, not only the live disk', async function () {
      const { esxi, vimClient } = await cbtEsxi({ powerState: 'poweredOn' })

      // the pass which reads a running VM up to its last snapshot asks for the disk of that
      // snapshot, which is not the one the VM is writing to
      await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm.vmdk')

      const { args } = vimClient.callsTo('QueryChangedDiskAreas')[0]
      assert.deepEqual(args.snapshot, moRef('VirtualMachineSnapshot', 'snapshot-2'))
      assert.equal(args.changeId, '*')
    })

    it('reads the disk itself when nothing can describe a whole disk', async function () {
      const fetched = []
      const { esxi } = await connectedEsxi({
        fetch: async url => {
          fetched.push(url.pathname)
          return response({ status: 206, body: 'not a vmdk descriptor' })
        },
      })

      // the metadata reading describes a single link of the chain: handing one
      // over as the map of a whole disk would drop everything its parents hold
      assert.equal(await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk'), undefined)
      assert.deepEqual(fetched, [])
    })

    it('reads what it is addressed by once for every disk of a VM', async function () {
      const { esxi, vimClient } = await cbtEsxi()

      const changeTracking = await esxi.getChangeTracking('vm-1')
      // the devices, the power state, the snapshot tree, then the devices of the two snapshots
      const reads = vimClient.callsTo('RetrievePropertiesEx').length
      assert.equal(reads, 5)

      await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { changeTracking })
      await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { changeTracking })

      // none of it is per disk: resolving it per disk used to issue the same calls, at the same
      // time, once per disk of the VM
      assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, reads)
      assert.equal(vimClient.callsTo('QueryChangedDiskAreas').length, 2)
    })

    it('does not ask the host again when the caller already found it does not answer', async function () {
      const { esxi, vimClient } = await cbtEsxi()

      // `null` is a caller which read it itself and failed: every disk asking again would only
      // repeat the same failing reads before falling back
      assert.equal(await esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { changeTracking: null }), undefined)

      assert.equal(vimClient.callsTo('RetrievePropertiesEx').length, 0)
      assert.equal(vimClient.callsTo('QueryChangedDiskAreas').length, 0)
    })

    it('refuses a map which does not fit the disk', async function () {
      const { esxi } = await cbtEsxi({
        changedArea: [
          { start: 0, length: 2 * 65536 },
          // overlaps the previous one: read out of order, `NbdDisk` would throw mid-transfer
          { start: 65536, length: 65536 },
        ],
      })

      await assert.rejects(
        esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { baseDiskPath: 'a.vm/vm.vmdk' }),
        { code: 'NO_DATA_MAP' }
      )
    })

    it('refuses an answer which does not move forward', async function () {
      const { esxi, vimClient } = await cbtEsxi({
        // a host answering a zero length would otherwise be asked until the cap
        queryChangedDiskAreas: () => ({ returnval: { startOffset: 0, length: 0, changedArea: [] } }),
      })

      await assert.rejects(
        esxi.getDataMap('vm-1', 'ds main', 'a.vm/vm-000001.vmdk', { baseDiskPath: 'a.vm/vm.vmdk' }),
        { code: 'NO_DATA_MAP' }
      )
      assert.equal(vimClient.callsTo('QueryChangedDiskAreas').length, 1)
    })

    describe('isChangeTrackingReady', function () {
      it('is ready when the host answers for every disk of a powered off VM', async function () {
        const { esxi, vimClient } = await cbtEsxi()

        assert.equal(await esxi.isChangeTrackingReady('vm-1'), true)
        // a single answer per disk is enough, the disk is not walked
        const queries = vimClient.callsTo('QueryChangedDiskAreas')
        assert.equal(queries.length, 1)
        assert.deepEqual(queries[0].args, { _this: 'vm-1', deviceKey: 2000, startOffset: 0, changeId: '*' })
      })

      it('is not ready when the host refuses to answer for a disk of a powered off VM', async function () {
        const { esxi } = await cbtEsxi({
          queryChangedDiskAreas: () => {
            throw Object.assign(new Error('FileFault'), { code: 'FileFault' })
          },
        })

        assert.equal(await esxi.isChangeTrackingReady('vm-1'), false)
      })

      it('is ready when the current snapshot of a running VM recorded a changeId', async function () {
        const { esxi, vimClient } = await cbtEsxi({ powerState: 'poweredOn' })

        assert.equal(await esxi.isChangeTrackingReady('vm-1'), true)
        assert.equal(vimClient.callsTo('QueryChangedDiskAreas').length, 0)
      })

      it('is not ready when the current snapshot of a running VM predates the tracking', async function () {
        // e.g. a previous run turned the tracking on, then failed before taking its snapshot
        const { esxi } = await cbtEsxi({ powerState: 'poweredOn', changeId: null })

        assert.equal(await esxi.isChangeTrackingReady('vm-1'), false)
      })
    })
  })
})

describe('getVecturaSpawnSettings', function () {
  const vecturaEsxi = async () => {
    const { esxi } = await connectedEsxi()
    // the only step needing the real host
    esxi.getServerThumbprint = async () => 'sha256:AA:BB:CC'
    return esxi
  }

  it('builds the vectura command line of one disk', async function () {
    const esxi = await vecturaEsxi()

    const { args, command, exportname } = await esxi.getVecturaSpawnSettings('1', '[ds main] vm/vm.vmdk')

    assert.equal(command, VECTURA_BIN)
    assert.deepEqual(args, [
      'serve',
      '--host',
      'esxi.test',
      '--user',
      'user',
      '--vm-id',
      '1',
      '--disk',
      '[ds main] vm/vm.vmdk',
      '--thumbprint',
      'sha256:AA:BB:CC',
    ])
    // vectura serves a single unnamed export
    assert.equal(exportname, '')
  })

  it('passes the password through the environment and never on the command line', async function () {
    const esxi = await vecturaEsxi()

    const { args, env } = await esxi.getVecturaSpawnSettings('1', '[ds main] vm/vm.vmdk')

    assert.equal(env.VECTURA_PASSWORD, 'password')
    assert.equal(
      args.some(argument => argument.includes('password')),
      false
    )
  })

  it('leaves compression and depth out unless they are asked for', async function () {
    const esxi = await vecturaEsxi()

    const { args } = await esxi.getVecturaSpawnSettings('1', '[ds main] vm/vm.vmdk', { compression: 'none', depth: 4 })

    assert.deepEqual(args.slice(-4), ['--compression', 'none', '--depth', '4'])

    const { args: bare } = await esxi.getVecturaSpawnSettings('1', '[ds main] vm/vm.vmdk')
    assert.equal(bare.includes('--compression'), false)
    assert.equal(bare.includes('--depth'), false)
  })
})
