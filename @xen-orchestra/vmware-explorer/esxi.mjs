import { asyncEach } from '@vates/async-each'
import { createLogger } from '@xen-orchestra/log'
import { dirname } from 'node:path'
import { EventEmitter } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { Agent, request } from 'undici'

import { normalizeDatastorePath, parseDatastorePath, resolveDiskLocation } from './_paths.mjs'
import { buildInventory, parseDevices, parseGuestNics, reachingHostIds } from './_inventory.mjs'
import { getCertificateThumbprint } from './_thumbprint.mjs'
import { formatVecturaArgs, VECTURA_BIN } from './_vectura.mjs'
import { COWD_HEADER_LENGTH, grainDirectoryToDataMap, parseCowdHeader } from './parsers/cowd.mjs'
import { UNSAFE_KEYS } from './parsers/utils.mjs'
import parseVmdk from './parsers/vmdk.mjs'
import parseVmsd from './parsers/vmsd.mjs'
import parseVmx from './parsers/vmx.mjs'
import { asArray, normalizeSoapValue } from './soap/normalize.mjs'
import {
  moRef,
  objectSpec,
  optionValue,
  paraVirtualScsiController,
  propertyFilterSpec,
  propertySpec,
  queryChangedDiskAreasArgs,
  retrieveOptions,
  traversalSpec,
  virtualDeviceConfigSpec,
  virtualDeviceConnectInfo,
  virtualDisk,
  virtualDiskFlatVer2BackingInfo,
  virtualEthernetCardNetworkBackingInfo,
  virtualMachineConfigSpec,
  virtualMachineFileInfo,
  virtualVmxnet3,
} from './soap/specs.mjs'
import { VimClient } from './soap/VimClient.mjs'

const { info, warn } = createLogger('xo:vmware-explorer:esxi')

const DEFAULT_DOWNLOAD_RETRIES = 4
// a vmdk descriptor is a text file of a few hundred bytes, but a long parentFileNameHint pushes
// its extent line further
const DESCRIPTOR_READ_LENGTH = 4096
// a vmdk descriptor is a small file, but the /folder endpoint of a host is not fast
const DESCRIPTOR_CONCURRENCY = 4
// each datastore is two small property reads
const DATASTORE_CONCURRENCY = 4
const DEFAULT_HEADERS_TIMEOUT = 60e3
// between two reads of the address the VMware tools of a VM report
const GUEST_ADDRESS_POLL_DELAY = 3e3
const DEFAULT_RETRY_DELAY = 2e3
// every caller of `#waitForTaskEnd` passes its own deadline, this is only the guardrail for the
// next one: the timeout is compared against, so an undefined one would poll for ever
const DEFAULT_TASK_TIMEOUT = 60e3
// one CBT answer covers a range of the disk, and a fragmented one needs several. The cap only
// exists so that a host answering without ever moving forward cannot loop for ever, the progress
// of every answer is checked as well
const MAX_CBT_QUERIES = 1024
const MAX_RETRY_DELAY = 30e3
const MAX_TASK_POLL_DELAY = 5e3

// a failure which will not fix itself must not be retried: a missing file, a rejected
// authentication or a programming error only delay the report of the real problem
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504])
const SESSION_EXPIRED = 'ESXI_SESSION_EXPIRED'
const RETRYABLE_CODES = new Set([
  SESSION_EXPIRED,
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EPIPE',
  'ETIMEDOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_SOCKET',
])

function isRetryableError(error) {
  // `fetch` reports a network failure as `TypeError: fetch failed`, with the real error as cause
  if (RETRYABLE_CODES.has(error?.code) || RETRYABLE_CODES.has(error?.cause?.code)) {
    return true
  }
  const status = error?.cause?.status
  if (status !== undefined) {
    return RETRYABLE_STATUS.has(status)
  }
  // the host did not send its response headers in time
  return error?.name === 'TimeoutError'
}

/**
 * Everything the change tracking of a VM is addressed by, as {@link Esxi#getChangeTracking} reads
 * it. Opaque to its caller, which reads it once and hands it back to {@link Esxi#getDataMap}.
 *
 * @typedef {object} ChangeTracking
 * @property {string} [currentSnapshotId] - the snapshot a running VM has to be described through,
 * absent when it has none
 * @property {unknown} devices - `config.hardware.device` of the VM
 * @property {string} powerState
 * @property {Map<string, unknown>} snapshotDevices - `config.hardware.device` of each snapshot, by
 * managed object reference: a snapshot holds the disks as they were when it was taken
 * @property {string[]} snapshotIds
 */

/**
 * Every snapshot of a tree, walked down.
 *
 * The snapshots of a VM are a tree, and a `changeId` can be held by any of them.
 *
 * @param {unknown} rootList - a `rootSnapshotList`, or the `childSnapshotList` of the recursion
 * @param {string[]} [ids] - accumulator of the recursion
 * @returns {string[]} the managed object reference of each snapshot of the tree
 */
function collectSnapshotIds(rootList, ids = []) {
  for (const node of asArray(rootList)) {
    // the tree carries managed object references, which are not normalized: only the value of the
    // property that was read is
    const id = node.snapshot?.$value ?? node.snapshot
    if (id !== undefined) {
      ids.push(id)
    }
    collectSnapshotIds(node.childSnapshotList, ids)
  }
  return ids
}

// a device of `config.hardware.device` is a VirtualDisk only through its declared type
const isVirtualDisk = device => device?.attributes?.['xsi:type'] === 'VirtualDisk'

// the SCSI controllers a disk can be hot added to, SATA and NVMe ones have to be named by the caller
const SCSI_CONTROLLER_TYPES = new Set([
  'ParaVirtualSCSIController',
  'VirtualBusLogicController',
  'VirtualLsiLogicController',
  'VirtualLsiLogicSASController',
])
const SCSI_UNITS_PER_CONTROLLER = 16
// the controller itself sits on the bus, at this unit unless it says otherwise
const DEFAULT_SCSI_CONTROLLER_UNIT = 7

// vSphere has no read-only disk mode: the writes of the guest go to a redo log, which is dropped
// when the disk is detached or the VM powered off. The file itself is never written to, and an
// independent disk is left out of the snapshots of the VM
const READ_ONLY_DISK_MODE = 'independent_nonpersistent'

/**
 * A disk {@link Esxi#checkDiskAttachable} found nothing against.
 *
 * @typedef {object} AttachableDisk
 * @property {true} attachable
 * @property {string} datastoreType - `VMFS`, `NFS`, `NFS41`, `vsan`, `VVOL`, `PMEM`…
 * @property {boolean} shared - whether more than one host can mount the datastore
 */

/**
 * A disk the VM cannot be given, and why.
 *
 * @typedef {object} UnattachableDisk
 * @property {false} attachable
 * @property {'DATASTORE_INACCESSIBLE' | 'DATASTORE_NOT_MOUNTED'} code
 * @property {string} reason
 * @property {string} datastoreType
 * @property {boolean} shared
 */

// the SOAP library does not always convert the booleans of the answer
const isTrue = value => String(value) === 'true'

const isScsiController = device => SCSI_CONTROLLER_TYPES.has(device?.attributes?.['xsi:type'])

/**
 * The first SCSI controller slot no device uses.
 *
 * @param {unknown} devices - value of `config.hardware.device`
 * @returns {{ controllerKey: number, unitNumber: number } | undefined}
 */
function findFreeScsiSlot(devices) {
  const allDevices = asArray(devices?.VirtualDevice)
  // the SOAP library does not always convert the integers of the answer
  const controllers = allDevices.filter(isScsiController).sort((a, b) => Number(a.busNumber) - Number(b.busNumber))
  for (const controller of controllers) {
    const controllerKey = Number(controller.key)
    const usedUnits = new Set(
      allDevices
        .filter(device => Number(device.controllerKey) === controllerKey)
        .map(device => Number(device.unitNumber))
    )
    usedUnits.add(Number(controller.scsiCtlrUnitNumber ?? DEFAULT_SCSI_CONTROLLER_UNIT))
    for (let unitNumber = 0; unitNumber < SCSI_UNITS_PER_CONTROLLER; unitNumber++) {
      if (!usedUnits.has(unitNumber)) {
        return { controllerKey, unitNumber }
      }
    }
  }
}

// `TaskInfo.error` is a LocalizedMethodFault: the concrete fault type is the `xsi:type` of its
// `fault` element, and the parser may expose it at either level depending on the response
const taskFaultType = error => error?.fault?.attributes?.['xsi:type'] ?? error?.attributes?.['xsi:type']
const taskFaultMessage = error => error?.localizedMessage ?? error?.fault?.localizedMessage

export default class Esxi extends EventEmitter {
  #connected
  #cookies
  #datacenterIds // map datastore name => managed object reference of its datacenter
  #datastoreIds // map datastore name => managed object reference
  #dcPaths // map datastore name => datacenter name
  #fetchImpl
  #host
  #httpsAgent
  #user
  #password
  #thumbprint
  #vimClient

  /**
   * @param {string} host
   * @param {string} user
   * @param {string} password
   * @param {boolean} sslVerify
   * @param {object} [options]
   * @param {typeof globalThis.fetch} [options.fetch] - injectable fetch implementation, for tests
   * @param {object} [options.vimClient] - injectable SOAP client, for tests
   */
  constructor(host, user, password, sslVerify, { fetch: fetchImplementation, vimClient } = {}) {
    super()
    this.#fetchImpl = fetchImplementation ?? globalThis.fetch
    this.#host = host.trim()
    this.#user = user
    this.#password = password
    if (!sslVerify) {
      this.#httpsAgent = new Agent({
        connect: {
          rejectUnauthorized: false,
        },
      })
    }

    this.#vimClient =
      vimClient ?? new VimClient(host, user, password, sslVerify, { onError: error => this.#onError(error) })

    // every method awaits this promise, the event is kept for the callers relying on it
    this.#connected = this.#connect()
    this.#connected.then(
      () => this.emit('ready'),
      error => this.#onError(error)
    )
  }

  async #connect() {
    await this.#vimClient.connect()
    // the datacenter of a datastore is needed to download a file from it
    await this.#computeDatacenters()
  }

  #onError(error) {
    // an 'error' event without any listener terminates the process, and a caller waiting for
    // 'ready' has no reason to still be listening once connected
    if (this.listenerCount('error') > 0) {
      this.emit('error', error)
    } else {
      warn('esxi client error', { error, host: this.#host })
    }
  }

  /**
   * Closes the session on the host.
   *
   * @returns {Promise<void>}
   */
  async close() {
    // the vectura processes are owned by the `NbdStdioClient` reading through them, and stopped
    // when it disconnects: there is nothing to reap here
    await this.#vimClient.close()
    await this.#httpsAgent?.close()
  }

  async #computeDatacenters() {
    // the names of the datastores are read in one call instead of one per datastore: a host with
    // many datastores used to issue as many requests, all in flight at the same time
    const [datacenters, datastores] = await Promise.all([
      // the datastore property is a collection of datastore ids
      this.search('Datacenter', ['name', 'datastore']),
      this.search('Datastore', ['name']),
    ])

    const dcPaths = {}
    const datacenterIds = {}
    for (const [datacenterId, { datastore, name: datacenterName }] of Object.entries(datacenters)) {
      for (const reference of asArray(datastore?.ManagedObjectReference)) {
        const datastoreName = datastores[reference.$value]?.name
        if (datastoreName === undefined) {
          warn('a datastore of a datacenter is not listed', { datacenterName, datastore: reference.$value })
          continue
        }
        dcPaths[datastoreName] = datacenterName
        datacenterIds[datastoreName] = datacenterId
      }
    }
    this.#dcPaths = dcPaths
    this.#datacenterIds = datacenterIds
    this.#datastoreIds = Object.fromEntries(Object.entries(datastores).map(([id, { name }]) => [name, id]))
  }

  #findDatacenter(dataStore) {
    const dcPath = this.#dcPaths?.[dataStore]
    if (dcPath === undefined) {
      warn("can't find datacenter for datastore", { datacenters: this.#dcPaths, dataStore })
      // an assertion error used to be thrown, naming neither the datastore nor the known ones
      const error = new Error(`can't find the datacenter of the datastore ${dataStore}`)
      error.code = 'DATACENTER_NOT_FOUND'
      error.dataStore = dataStore
      error.dataStores = Object.keys(this.#dcPaths ?? {})
      throw error
    }
    return dcPath
  }

  // the paths come from the inventory: a path which cannot be placed is not an answer about the disk,
  // it is a bug or a stale inventory. The datastores are only known once connected
  /**
   * @param {string} fileName - datastore path, e.g. `[datastore1] vm/vm.vmdk`
   * @returns {{ datastoreId: string, datastoreName: string }}
   */
  #findDatastore(fileName) {
    const datastoreName = parseDatastorePath(fileName)?.datastoreName
    if (datastoreName === undefined) {
      const error = new Error(`${fileName} is not a datastore path`)
      error.code = 'INVALID_PATH'
      error.filePath = fileName
      throw error
    }
    const datastoreId = this.#datastoreIds[datastoreName]
    if (datastoreId === undefined) {
      const error = new Error(`the datastore ${datastoreName} of ${fileName} is unknown to ${this.#host}`)
      error.code = 'DATASTORE_NOT_FOUND'
      // same context as DATACENTER_NOT_FOUND
      error.dataStore = datastoreName
      error.dataStores = Object.keys(this.#datastoreIds)
      error.filePath = fileName
      throw error
    }
    return { datastoreId, datastoreName }
  }

  async #fetch(url, { range, signal, headersTimeout = DEFAULT_HEADERS_TIMEOUT } = {}) {
    const headers = {}
    if (this.#cookies !== undefined) {
      headers.cookie = this.#cookies
    } else {
      headers.Authorization = 'Basic ' + Buffer.from(this.#user + ':' + this.#password).toString('base64')
    }
    if (range !== undefined) {
      headers.Range = 'bytes=' + range
    }

    // the timeout covers the response headers only: the body of a disk legitimately takes hours,
    // an abort signal outliving the headers would cut the stream in the middle
    const controller = new AbortController()
    const timer = setTimeout(() => {
      controller.abort(new DOMException(`no response header after ${headersTimeout}ms`, 'TimeoutError'))
    }, headersTimeout)

    let res
    try {
      res = await this.#fetchImpl(url, {
        dispatcher: this.#httpsAgent,
        method: 'GET',
        headers,
        // the caller keeps the ability to abort the body
        signal: signal === undefined ? controller.signal : AbortSignal.any([controller.signal, signal]),
      })
    } finally {
      clearTimeout(timer)
    }

    if (res.status < 200 || res.status >= 300) {
      // the body must be consumed or the connection is never released, and it usually explains the
      // failure better than the status alone
      const body = await res.text().catch(() => undefined)
      const error = new Error(res.status + ' ' + res.statusText + ' ' + url)
      error.cause = { status: res.status, statusText: res.statusText, url: String(url), body: body?.slice(0, 2048) }
      if ((res.status === 401 || res.status === 403) && headers.cookie !== undefined) {
        // the session expired, which happens on an import lasting hours: forget it so that the
        // next attempt authenticates again
        this.#cookies = undefined
        error.code = SESSION_EXPIRED
      }
      throw error
    }

    if (range !== undefined && res.status !== 206) {
      // A host answers the whole file when the range covers it entirely: `/folder` does it for a
      // vmdk descriptor of a few hundred bytes read as `0-511`. That is harmless, since such an
      // answer starts at the first byte and holds no more than what was asked.
      //
      // Anything else is not the requested range, and reading it as if it were would silently use
      // the wrong offset, or as much memory as the file is big
      const [start, end] = range.split('-').map(Number)
      const rawLength = res.headers.get('content-length')
      const length = Number(rawLength)
      // an answer whose size is unknown ( chunked ) cannot be checked, and `Number(null)` is 0
      if (start !== 0 || rawLength === null || !Number.isInteger(length) || length > end - start + 1) {
        await res.body?.cancel()
        const error = new Error(
          `the range ${range} was ignored by the host (status ${res.status}, ${res.headers.get('content-length')} bytes) ${url}`
        )
        error.code = 'RANGE_IGNORED'
        error.cause = { status: res.status, url: String(url), range, length }
        throw error
      }
    }

    const cookies = res.headers.getSetCookie?.() ?? []
    if (cookies.length > 0) {
      // reusing the session saves a full authentication on every range request
      this.#cookies = cookies.map(cookie => cookie.split(';')[0]).join('; ')
    }

    return res
  }

  async #download(dataStore, path, { range, signal } = {}) {
    // the datacenter of the datastore is only known once connected
    await this.#connected
    const url = new URL('https://localhost')
    url.host = this.#host
    url.pathname = '/folder/' + path
    url.searchParams.set('dcPath', this.#findDatacenter(dataStore))
    url.searchParams.set('dsName', dataStore)

    return this.#fetch(url, { range, signal })
  }

  /**
   * Downloads a file of a datastore, or a range of it.
   *
   * @param {string} dataStore - name of the datastore
   * @param {string} path - path of the file in the datastore
   * @param {object} [options]
   * @param {string} [options.range] - inclusive byte range, e.g. `0-511`
   * @param {number} [options.retries] - how many times a retryable failure is retried
   * @param {number} [options.retryDelay] - in ms, doubled at every attempt
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<Response>}
   */
  async download(
    dataStore,
    path,
    { range, retries = DEFAULT_DOWNLOAD_RETRIES, retryDelay = DEFAULT_RETRY_DELAY, signal } = {}
  ) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.#download(dataStore, path, { range, signal })
      } catch (error) {
        signal?.throwIfAborted()
        // retrying a missing file or a rejected authentication only delays the failure
        if (attempt >= retries || !isRetryableError(error)) {
          throw error
        }
        const wait = Math.round(
          Math.min(retryDelay * 2 ** attempt, MAX_RETRY_DELAY) * (0.5 + Math.random() / 2) // jitter
        )
        warn('download failed, will retry', { attempt: attempt + 1, dataStore, delay: wait, error, path, range })
        await delay(wait, undefined, { signal })
      }
    }
  }

  /**
   * Uploads a file to a datastore, replacing it when it exists. Its folder must exist, see
   * {@link makeDirectory}.
   *
   * Never retried: a body which is a stream cannot be read again.
   *
   * @param {string} dataStore - name of the datastore
   * @param {string} path - path of the file in the datastore
   * @param {import('node:stream').Readable | Buffer | string} body
   * @param {object} options
   * @param {number} options.size - in bytes, the host has to be told before the body is sent
   * @param {number} [options.timeout] - in ms, for the whole upload
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<void>}
   */
  async upload(dataStore, path, body, { size, signal, timeout = 60 * 60e3 }) {
    // the datacenter of the datastore is only known once connected
    await this.#connected
    const url = new URL('https://localhost')
    url.host = this.#host
    url.pathname = '/folder/' + path
    url.searchParams.set('dcPath', this.#findDatacenter(dataStore))
    url.searchParams.set('dsName', dataStore)

    const deadline = AbortSignal.timeout(timeout)
    // not `fetch`: it sends a stream in chunks, without the length the host waits for
    const response = await request(url, {
      body,
      dispatcher: this.#httpsAgent,
      headers: {
        // not the session of the downloads: it may expire during the upload, which cannot be retried
        authorization: 'Basic ' + Buffer.from(this.#user + ':' + this.#password).toString('base64'),
        'content-length': String(size),
        'content-type': 'application/octet-stream',
      },
      method: 'PUT',
      signal: signal === undefined ? deadline : AbortSignal.any([deadline, signal]),
    })
    // the body must be consumed or the connection is never released
    const responseBody = await response.body.text().catch(() => undefined)
    if (response.statusCode < 200 || response.statusCode >= 300) {
      const error = new Error(`${response.statusCode} while uploading ${url}`)
      error.cause = { status: response.statusCode, url: String(url), body: responseBody?.slice(0, 2048) }
      throw error
    }
  }

  /**
   * Creates a folder of a datastore, with its parents. Does nothing when it exists.
   *
   * @param {string} dataStore - name of the datastore
   * @param {string} path - path of the folder in the datastore
   * @returns {Promise<void>}
   */
  async makeDirectory(dataStore, path) {
    await this.#connected
    // checks the datastore, with the same error as a download
    this.#findDatacenter(dataStore)
    try {
      await this.#vimClient.call('MakeDirectory', {
        _this: this.#vimClient.serviceContent.fileManager,
        name: `[${dataStore}] ${path}`,
        datacenter: moRef('Datacenter', this.#datacenterIds[dataStore]),
        createParentDirectories: true,
      })
    } catch (error) {
      if (error.code !== 'FileAlreadyExists') {
        throw error
      }
    }
  }

  // inspired from https://github.com/reedog117/node-vsphere-soap/blob/master/test/vsphere-soap.test.js#L95
  /**
   * Lists the objects of a type with the given properties.
   *
   * @param {string} type - "ComputeResource", "Datacenter", "Datastore", "DistributedVirtualSwitch",
   * "Folder", "HostSystem", "Network", "ResourcePool" or "VirtualMachine"
   * ( from https://github.com/vmware/govmomi/issues/2595#issuecomment-966604502 )
   * @param {ReadonlyArray<string>} properties
   * @param {object} [options]
   * @param {number} [options.maxObjects] - objects per page
   * @returns {Promise<Record<string, object>>} properties indexed by managed object reference
   */
  async search(type, properties, { maxObjects = 100 } = {}) {
    await this.#vimClient.connect()
    // get property collector
    const propertyCollector = this.#vimClient.serviceContent.propertyCollector
    // get view manager
    const viewManager = this.#vimClient.serviceContent.viewManager
    // get root folder
    const rootFolder = this.#vimClient.serviceContent.rootFolder
    let result = await this.#vimClient.call('CreateContainerView', {
      _this: viewManager,
      container: rootFolder,
      type: [type],
      recursive: true,
    })

    // build all the data structures needed to query all the vm names
    const containerView = result.returnval

    // the specs are built in schema order, and the `xsi:type` are mandatory or else the server may
    // mis-recognize the types
    const filterSpec = propertyFilterSpec({
      // every path has the same type, so one spec carries them all
      propSet: [propertySpec({ type, pathSet: properties })],
      objectSet: [
        objectSpec({
          obj: containerView,
          skip: true,
          selectSet: [traversalSpec({ name: 'traverseEntities', type: 'ContainerView', path: 'view', skip: false })],
        }),
      ],
    })

    const objects = {}
    // the token of the page being retrieved, as long as it has not been consumed
    let pendingToken
    try {
      result = await this.#vimClient.call('RetrievePropertiesEx', {
        _this: propertyCollector,
        specSet: [filterSpec],
        options: retrieveOptions({ maxObjects }),
      })

      for (;;) {
        // `returnval` is absent when no object matches
        const returnval = result?.returnval
        if (returnval === undefined) {
          break
        }

        for (const { obj, propSet } of asArray(returnval.objects)) {
          // `obj.$value` and `name` come from the SOAP response, and are used as keys: a reserved
          // one would repoint the prototype of `objects` instead of holding a data property
          if (UNSAFE_KEYS.has(obj.$value)) {
            continue
          }
          // an object can be split across pages
          const objectProperties = (objects[obj.$value] ??= {})
          // `propSet` is absent for an object with no readable property
          for (const { name, val } of asArray(propSet)) {
            if (UNSAFE_KEYS.has(name)) {
              continue
            }
            objectProperties[name] = normalizeSoapValue(val)
          }
        }

        pendingToken = returnval.token
        if (pendingToken === undefined) {
          break
        }
        result = await this.#vimClient.call('ContinueRetrievePropertiesEx', {
          _this: propertyCollector,
          token: pendingToken,
        })
      }
    } finally {
      if (pendingToken !== undefined) {
        // the retrieval was not consumed entirely, the server keeps its results until then
        await this.#vimClient
          .call('CancelRetrievePropertiesEx', { _this: propertyCollector, token: pendingToken })
          .catch(error => warn('failed to cancel the property retrieval', { error, token: pendingToken }))
      }
      // a view is a server side resource: not destroying it leaks one per search
      await this.#vimClient
        .call('DestroyView', { _this: containerView })
        .catch(error => warn('failed to destroy the container view', { error, type }))
    }

    return objects
  }

  async #inspectVmdk(dataStores, currentDataStore, currentPath, filePath, { signal } = {}) {
    const { dataStore: diskDataStore, path: diskPath } = resolveDiskLocation({
      dataStores,
      currentDataStore,
      currentPath,
      filePath,
    })

    const vmdkRes = await this.download(diskDataStore, diskPath, { signal })
    const text = await vmdkRes.text()
    const parsed = parseVmdk(text)

    // unlike its name, the url of a datastore does not change when it is renamed. Normalized: vCenter
    // and a standalone ESXi do not report it in the same form
    // the last one, as `#datastoreIds` does for a name used in several datacenters
    const datastoreUrl = Object.entries(dataStores).findLast(([, { name }]) => name === diskDataStore)?.[0]

    return {
      ...parsed,
      datastore: diskDataStore,
      datastoreUrl: datastoreUrl === undefined ? undefined : normalizeDatastorePath(datastoreUrl),
      path: dirname(diskPath),
      diskPath,
      descriptionLabel: '',
    }
  }

  /**
   * The instance UUID of the vCenter, a standalone ESXi has none.
   *
   * @returns {string | undefined}
   */
  get instanceUuid() {
    /** @type {{ serviceContent?: { about?: import('./_inventory.mjs').RawAboutInfo } }} */
    const vimClient = this.#vimClient
    return vimClient.serviceContent?.about?.instanceUuid
  }

  /**
   * Everything needed to choose what to migrate and where: the whole inventory, read once.
   *
   * Only the properties used are requested: `config` as a whole is large, and read for every VM.
   * The objects reference each other through their managed object references.
   *
   * The device list of every VM is built: the wizard shows the disks and the network cards of all of
   * them, and a start reads the inventory again so that it is planned against the current state.
   *
   * @returns {Promise<import('@vates/types').VmwareInventory>}
   */
  async getInventory() {
    await this.#connected
    /** @type {[Record<string, import('./_inventory.mjs').RawDatacenter>, Record<string, import('./_inventory.mjs').RawCluster>, Record<string, import('./_inventory.mjs').RawHost>, Record<string, import('./_inventory.mjs').RawDatastore>, Record<string, import('./_inventory.mjs').RawNetwork>, Record<string, import('./_inventory.mjs').RawPortgroup>, Record<string, import('./_inventory.mjs').RawVm>, Record<string, import('./_inventory.mjs').RawChild>, Record<string, import('./_inventory.mjs').RawChild>]} */
    const [datacenters, clusters, hosts, datastores, networks, portgroups, vms, folders, computeResources] =
      await Promise.all([
        this.search('Datacenter', ['name']),
        this.search('ClusterComputeResource', ['name', 'parent']),
        this.search('HostSystem', ['name', 'parent']),
        this.search('Datastore', ['summary', 'host']),
        // the distributed port groups are networks too, with more properties of their own below
        this.search('Network', ['name']),
        this.search('DistributedVirtualPortgroup', ['name', 'key', 'config.defaultPortConfig']),
        this.search('VirtualMachine', [
          'config.name',
          'config.annotation',
          'config.instanceUuid',
          'config.firmware',
          // the whole object rather than `config.bootOptions.efiSecureBootEnabled`: that property only
          // exists since vSphere 6.5, and an unknown path fails the whole request (InvalidProperty)
          'config.bootOptions',
          'config.template',
          'config.hardware.numCPU',
          'config.hardware.memoryMB',
          'config.hardware.device',
          'runtime.powerState',
          'runtime.host',
          'datastore',
          'snapshot',
        ]),
        // only to walk up from a host or a cluster to its datacenter. A compute resource is the parent
        // of a standalone host, and the clusters are compute resources too
        this.search('Folder', ['parent']),
        this.search('ComputeResource', ['parent']),
      ])

    // AboutInfo: `instanceUuid` is only set by a vCenter, `apiType` is `VirtualCenter` or `HostAgent`
    /** @type {{ serviceContent?: { about?: import('./_inventory.mjs').RawAboutInfo } }} */
    const vimClient = this.#vimClient
    /** @type {import('./_inventory.mjs').RawAboutInfo} */
    const about = vimClient.serviceContent?.about ?? {}

    return buildInventory({
      about,
      datacenters,
      clusters,
      hosts,
      datastores,
      networks,
      portgroups,
      vms,
      folders,
      computeResources,
    })
  }

  async getAllVmMetadata() {
    const datas = await this.search('VirtualMachine', ['config', 'storage', 'runtime', 'layoutEx'])

    const metadata = []
    for (const [id, { config, layoutEx, runtime, storage }] of Object.entries(datas)) {
      // an incomplete VM, e.g. one being created: the fields below used to be dereferenced anyway,
      // which failed the whole listing. `config` can be reported without its `hardware` yet
      if (config?.hardware === undefined || runtime?.powerState === undefined || storage === undefined) {
        warn('ignoring a VM whose properties are incomplete', {
          id,
          missing: {
            'config.hardware': config?.hardware === undefined,
            'runtime.powerState': runtime?.powerState === undefined,
            storage: storage === undefined,
          },
        })
        continue
      }

      // vsan , maybe raw disk , that forbid access to a direct vmdk
      // descriptor may exist though with a .vmdk extension
      // structure of layoutEx is described in  https://developer.vmware.com/apis/1720/
      const layoutFiles = asArray(layoutEx?.file)
      let hasAllExtentsListed = true
      for (const disk of asArray(layoutEx?.disk)) {
        for (const link of asArray(disk.chain)) {
          const fileKeys = asArray(link.fileKey)
          // look for the disk extent data , not the descriptor
          if (!layoutFiles.some(file => fileKeys.includes(file.key) && file.type === 'diskExtent')) {
            hasAllExtentsListed = false
            break
          }
        }
        // one disk missing an extent is enough
        if (!hasAllExtentsListed) {
          break
        }
      }

      metadata.push({
        id,
        hasAllExtentsListed,
        nameLabel: config.name,
        memory: +config.hardware.memoryMB * 1024 * 1024,
        nCpus: +config.hardware.numCPU,
        guestToolsInstalled: false,
        firmware: config.firmware === 'efi' ? 'uefi' : config.firmware, // bios or uefi
        powerState: runtime.powerState,
        storage: asArray(storage.perDatastoreUsage).reduce(
          (prev, curr) => {
            return {
              used: prev.used + +(curr?.committed ?? 0),
              free: prev.free + +(curr?.uncommitted ?? 0),
            }
          },
          { used: 0, free: 0 }
        ),
      })
    }
    return metadata
  }

  async getTransferableVmMetadata(vmId, { signal } = {}) {
    const [config, runtime, guestNics] = await Promise.all([
      this.#retrieveProperty('VirtualMachine', vmId, 'config', { signal }),
      this.#retrieveProperty('VirtualMachine', vmId, 'runtime', { signal }),
      this.#getGuestNics(vmId, { signal }),
    ])

    const vmPathName = config.files.vmPathName
    const vmxLocation = parseDatastorePath(vmPathName)
    if (vmxLocation === undefined || !vmxLocation.path.endsWith('.vmx')) {
      // destructuring the null used to throw a TypeError naming nothing
      const error = new Error(`can't parse the path of the vmx of the VM ${vmId}: ${vmPathName}`)
      error.code = 'BAD_VMX_PATH'
      error.vmId = vmId
      throw error
    }
    const { datastoreName: dataStore, path: vmxPath } = vmxLocation

    const res = await this.download(dataStore, vmxPath, { signal })
    const vmx = parseVmx(await res.text())
    // list datastores
    const dataStores = {}
    Object.values(await this.search('Datastore', ['summary'])).forEach(({ summary }) => {
      dataStores[summary.url] = summary
    })

    const diskReferences = []
    let cdrom = false

    for (const key of Object.keys(vmx)) {
      const channelMatches = key.match(/^(scsi|ide|sata)[0-9]+$/)
      if (channelMatches === null) {
        continue
      }
      const channelType = channelMatches[1]
      const diskChannel = vmx[key]
      // the indexes of the channel are its own: iterating the compacted values used to label a
      // channel holding only `scsi0:1` as `scsi0:0`, and `node` is the disk identity used to
      // build the chains and to order the VBDs
      for (const [diskIndex, disk] of Object.entries(diskChannel)) {
        if (typeof disk !== 'object' || disk === null) {
          continue
        }
        // the keys of a vmx are case-insensitive: Veeam replicas write `devicetype` and `filename`
        const {
          devicetype: deviceType,
          filename: fileName,
          present,
        } = Object.fromEntries(Object.entries(disk).map(([property, value]) => [property.toLowerCase(), value]))
        // a removed device can leave its keys behind
        if (present?.toUpperCase() === 'FALSE') {
          continue
        }
        if (deviceType?.match(/cdrom/i)) {
          cdrom = true
          continue
        }
        // can be something other than a disk, like a controller card
        if (channelType === 'scsi' && !deviceType?.match(/^scsi-hardDisk$/i)) {
          continue
        }
        // an ide or sata disk may have no device type, but anything else is not a disk
        if (deviceType !== undefined && !deviceType.match(/hardDisk$/i)) {
          continue
        }
        if (fileName === undefined) {
          continue
        }

        diskReferences.push({ fileName, node: `${key}:${diskIndex}` })
      }
    }

    // the cards are read from the devices and not from the vmx: they carry the key the inventory names
    // them by, the vmx only has the address of a generated MAC, and lists the cards which are not present.
    // In the whole `config` they are the `device` elements themselves, not wrapped in a `VirtualDevice`
    // as the value of `config.hardware.device` is
    const networks = parseDevices({ VirtualDevice: config.hardware?.device }).nics.map(
      ({ key, label, macAddress, addressType, network, pciSlotNumber }) => ({
        key,
        label,
        macAddress,
        isGenerated: addressType === 'generated',
        network,
        pciSlotNumber,
      })
    )
    const inspect = fileName => this.#inspectVmdk(dataStores, dataStore, dirname(vmxPath), fileName, { signal })

    // one descriptor to download per disk: read serially, a long chain added a full round trip per
    // snapshot and per disk
    const disks = new Array(diskReferences.length)
    await asyncEach(
      diskReferences,
      async ({ fileName, node }, index) => {
        disks[index] = { ...(await inspect(fileName)), node }
      },
      { concurrency: DESCRIPTOR_CONCURRENCY, signal }
    )

    let snapshots
    try {
      const vmsd = await this.download(dataStore, vmxPath.replace(/\.vmx$/, '.vmsd'), { signal })
      snapshots = parseVmsd(await vmsd.text())
    } catch (error) {
      if (error.cause?.status !== 404) {
        // an unreadable vmsd used to be silently reported as "no snapshot", which turns a delta
        // transfer into a full one without telling anybody
        throw error
      }
      info('no vmsd file, the VM has no snapshot', { vmId })
    }

    if (snapshots !== undefined) {
      const snapshotDisks = []
      for (const snapshot of snapshots.snapshots ?? []) {
        for (const diskIndex of Object.keys(snapshot.disks ?? {})) {
          snapshotDisks.push({ disks: snapshot.disks, diskIndex })
        }
      }
      await asyncEach(
        snapshotDisks,
        async ({ disks: chainDisks, diskIndex }) => {
          const disk = chainDisks[diskIndex]
          chainDisks[diskIndex] = {
            node: disk?.node, // 'scsi0:0' , 'ide0:0', ...,
            ...(await inspect(disk.fileName)),
          }
        },
        { concurrency: DESCRIPTOR_CONCURRENCY, signal }
      )
    }

    return {
      name_label: config.name,
      memory: +config.hardware.memoryMB * 1024 * 1024,
      nCpus: +config.hardware.numCPU,
      guestToolsInstalled: false,
      guestId: config.guestId,
      guestFullName: config.guestFullName,
      firmware: config.firmware === 'efi' ? 'uefi' : config.firmware, // bios or uefi
      // unlike the moref, it survives the VM being unregistered and registered again
      instanceUuid: config.instanceUuid,
      secureBoot: isTrue(config.bootOptions?.efiSecureBootEnabled),
      powerState: runtime.powerState,
      snapshots,
      cdrom,
      disks,
      networks,
      guestNics,
      vmId,
    }
  }

  /**
   * The addresses of the network cards as the guest sees them, while it runs with the VMware tools.
   * Best effort: only used to carry a static network configuration over to XCP-ng.
   *
   * @param {string} vmId
   * @param {object} [options]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<import('./_inventory.mjs').GuestNic[]>}
   */
  async #getGuestNics(vmId, { signal } = {}) {
    try {
      return parseGuestNics(await this.#retrieveProperty('VirtualMachine', vmId, 'guest.net', { signal }))
    } catch (error) {
      signal?.throwIfAborted()
      // the property is absent when the guest does not run, or runs without the tools
      if (error.code !== 'NO_PROPERTY') {
        warn('failed to read the network cards of the guest', { error, vmId })
      }
      return []
    }
  }

  /**
   * Extracts the id of the task started by a `*_Task` method.
   *
   * @param {object} result - result of the call
   * @param {string} method
   * @returns {string}
   */
  #taskIdOf(result, method) {
    const taskId = result?.returnval?.$value
    if (taskId === undefined) {
      const error = new Error(`${method} did not return a task`)
      error.code = 'NO_TASK'
      error.cause = result
      throw error
    }
    return taskId
  }

  /**
   * Polls a task until it ends.
   *
   * @param {string} taskId
   * @param {object} [options]
   * @param {string} [options.method] - name of the method which started the task, for the messages
   * @param {number} [options.timeout] - in ms, how long the task is given to complete
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} the `info` of the successful task
   */
  async #waitForTaskEnd(taskId, { method = 'task', timeout = DEFAULT_TASK_TIMEOUT, signal } = {}) {
    const start = Date.now()
    let pollDelay = 500
    for (;;) {
      signal?.throwIfAborted()

      let info
      try {
        // https://developer.vmware.com/apis/1720/
        info = await this.#retrieveProperty('Task', taskId, 'info', { signal })
      } catch (error) {
        // the task keeps running on the host: a transient failure of a single poll must not fail
        // an operation which legitimately lasts hours, and be reported as if nothing was running
        if (!isRetryableError(error) || Date.now() - start >= timeout) {
          throw error
        }
        warn('failed to read the state of a task, will poll again', { error, method, taskId })
        await delay(pollDelay, undefined, { signal })
        pollDelay = Math.min(pollDelay * 2, MAX_TASK_POLL_DELAY)
        continue
      }

      const { state } = info

      if (state === 'success') {
        return info
      }

      if (state === 'error') {
        // don't burn the whole timeout on a task which already failed
        const error = new Error(`${method} failed: ${taskFaultMessage(info.error) ?? 'unknown fault'}`)
        // the fault type when the host named one, so that a caller can branch on it
        error.code = taskFaultType(info.error) ?? 'TASK_FAILED'
        error.cause = info.error
        warn('task ended in error', { taskId, method, state, error })
        throw error
      }

      if (Date.now() - start >= timeout) {
        const error = new Error(`${method} did not complete within ${Math.round(timeout / 1000)}s (state: ${state})`)
        // the task keeps running on the host: this is not retryable, starting a second one would
        // not make the first go away
        error.code = 'TASK_TIMEOUT'
        error.cause = info
        warn('task timed out', { taskId, method, state })
        throw error
      }

      await delay(pollDelay, undefined, { signal })
      pollDelay = Math.min(pollDelay * 2, MAX_TASK_POLL_DELAY)
    }
  }

  /**
   * Starts a vim25 method which returns a Task, and waits for that task to end.
   *
   * @param {string} method - name of the method, as exposed by the WSDL, e.g. `PowerOffVM_Task`
   * @param {object} args - arguments of the method. `_this` names the VM the task runs on, and is
   * attached to a failure. The schema declares them as a sequence, so they are sent in the order
   * they are given in here
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms, how long the task is given to complete
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} the `info` of the successful task
   */
  async #runTask(method, args, { signal, timeout } = {}) {
    const vmId = args._this
    const res = await this.#vimClient.call(method, args)
    try {
      return await this.#waitForTaskEnd(this.#taskIdOf(res, method), { method, signal, timeout })
    } catch (error) {
      error.vmId = vmId
      warn('a task on a VM failed', { error, method, vmId })
      throw error
    }
  }

  /**
   * Powers off a VM, and waits for it to be off.
   *
   * @param {string} vmId - id of the VM
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} the `info` of the successful task
   */
  async powerOff(vmId, { signal, timeout = 5 * 60e3 } = {}) {
    return this.#runTask('PowerOffVM_Task', { _this: vmId }, { signal, timeout })
  }

  /**
   * Shuts the guest down cleanly through the VMware tools, and waits for the VM to be off.
   *
   * A power off is the guest losing power: Windows leaves its NTFS volumes dirty, which then cannot be
   * written offline, e.g. by the repair ISO. The VM is powered off anyway when its tools do not run, when
   * the guest refuses to shut down, or does not within `timeout`.
   *
   * @param {string} vmId - id of the VM, powered on
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms, how long the guest is given to shut down
   * @param {number} [options.pollInterval] - in ms, between two reads of the power state
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<'shutdown' | 'powerOff'>} how the VM was stopped
   */
  async shutdown(vmId, { signal, timeout = 10 * 60e3, pollInterval = 5e3 } = {}) {
    const toolsStatus = await this.#retrieveProperty('VirtualMachine', vmId, 'guest.toolsRunningStatus', {
      signal,
    }).catch(error => {
      signal?.throwIfAborted()
      warn('failed to read the state of the VMware tools', { error, vmId })
    })

    if (toolsStatus === 'guestToolsRunning') {
      try {
        // not a task: the call returns once the guest has been asked to shut down
        await this.#vimClient.call('ShutdownGuest', { _this: vmId })
        await this.#waitPoweredOff(vmId, { signal, timeout, pollInterval })
        return 'shutdown'
      } catch (error) {
        signal?.throwIfAborted()
        warn('the guest did not shut down, powering it off', { error, vmId })
      }
    } else {
      info('the VMware tools do not run, powering the VM off', { toolsStatus, vmId })
    }

    try {
      await this.powerOff(vmId, { signal })
    } catch (error) {
      signal?.throwIfAborted()
      // the host refuses to power off a VM which is already off: the guest may have completed a shut
      // down whose request failed on our side, or the VM may have been stopped since the caller read
      // its power state, possibly long before
      const powerState = await this.#retrieveProperty('VirtualMachine', vmId, 'runtime.powerState', { signal })
      if (powerState === 'poweredOff') {
        return 'shutdown'
      }
      throw error
    }
    return 'powerOff'
  }

  async #waitPoweredOff(vmId, { signal, timeout, pollInterval }) {
    const deadline = Date.now() + timeout
    for (;;) {
      let powerState
      try {
        powerState = await this.#retrieveProperty('VirtualMachine', vmId, 'runtime.powerState', { signal })
      } catch (error) {
        // the guest keeps shutting down on the host: a transient failure of a single poll must not
        // end in powering off a guest which is about to be off
        if (!isRetryableError(error) || Date.now() >= deadline) {
          throw error
        }
        warn('failed to read the power state of a VM, will poll again', { error, vmId })
      }
      if (powerState === 'poweredOff') {
        return
      }
      if (Date.now() >= deadline) {
        const error = new Error(`the VM ${vmId} is still running ${timeout}ms after its guest was asked to shut down`)
        error.code = 'SHUTDOWN_TIMEOUT'
        error.vmId = vmId
        throw error
      }
      await delay(pollInterval, undefined, { signal })
    }
  }

  /**
   * Powers on a VM, and waits for the hypervisor to have started it.
   *
   * @param {string} vmId - id of the VM
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} the `info` of the successful task
   */
  async powerOn(vmId, { signal, timeout = 5 * 60e3 } = {}) {
    return this.#runTask('PowerOnVM_Task', { _this: vmId }, { signal, timeout })
  }

  /**
   * Waits for the VMware tools of a running VM to report its address.
   *
   * It is the address the guest considers its main one, and nothing tells that it can be reached
   * from here.
   *
   * @param {string} vmId - id of the VM
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<string>}
   */
  async waitForGuestAddress(vmId, { signal, timeout = 5 * 60e3 } = {}) {
    const deadline = Date.now() + timeout
    for (;;) {
      const address = await this.#retrieveProperty('VirtualMachine', vmId, 'guest.ipAddress', { signal }).catch(
        error => {
          // absent as long as the tools have nothing to report
          if (error.code === 'NO_PROPERTY') {
            return
          }
          // the guest keeps booting on the host: a transient failure of a single poll must not end
          // the wait
          if (!isRetryableError(error)) {
            throw error
          }
          warn('failed to read the address of a VM, will poll again', { error, vmId })
        }
      )
      if (address !== undefined) {
        return address
      }
      if (Date.now() >= deadline) {
        const error = new Error(`the VMware tools of the VM ${vmId} reported no address in ${timeout}ms`)
        error.code = 'NO_GUEST_ADDRESS'
        error.vmId = vmId
        throw error
      }
      await delay(GUEST_ADDRESS_POLL_DELAY, undefined, { signal })
    }
  }

  /**
   * Creates a VM around an existing vmdk, in the folder of this vmdk: a PVSCSI controller with the
   * disk at unit 0, and a network card. It is left powered off.
   *
   * @param {object} params
   * @param {string} params.name
   * @param {string} [params.annotation]
   * @param {string} params.hostId - managed object reference of the host the VM runs on
   * @param {string} params.fileName - datastore path of the descriptor, e.g. `[datastore1] vm/vm.vmdk`
   * @param {string} params.network - name of a standard port group of the host, a distributed one
   * is not supported
   * @param {number} params.numCpus
   * @param {number} params.memoryMb
   * @param {Record<string, string>} [params.extraConfig] - e.g. the `guestinfo` keys its guest reads
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<string>} id of the VM
   */
  async createVm(
    { name, annotation, hostId, fileName, network, numCpus, memoryMb, extraConfig = {} },
    { signal, timeout = 5 * 60e3 } = {}
  ) {
    await this.#connected
    const { datastoreName } = this.#findDatastore(fileName)
    const { path } = parseDatastorePath(fileName)

    // where a VM is created: the VM folder of the datacenter, and the resource pool of the host
    const [datacenters, hosts, computeResources] = await Promise.all([
      this.search('Datacenter', ['vmFolder']),
      this.search('HostSystem', ['parent']),
      // a cluster is a compute resource too
      this.search('ComputeResource', ['resourcePool']),
    ])
    const refOf = value => value?.$value ?? value
    const vmFolderId = refOf(datacenters[this.#datacenterIds[datastoreName]]?.vmFolder)
    const resourcePoolId = refOf(computeResources[refOf(hosts[hostId]?.parent)]?.resourcePool)
    if (vmFolderId === undefined || resourcePoolId === undefined) {
      const error = new Error(`no VM folder or no resource pool to create a VM on the host ${hostId}`)
      error.code = 'NO_PLACEMENT'
      error.hostId = hostId
      error.dataStore = datastoreName
      throw error
    }

    const controllerKey = 1000
    const { result } = await this.#runTask(
      'CreateVM_Task',
      {
        _this: moRef('Folder', vmFolderId),
        config: virtualMachineConfigSpec({
          name,
          // known to every version of ESXi
          guestId: 'otherLinux64Guest',
          annotation,
          files: virtualMachineFileInfo({ vmPathName: `[${datastoreName}] ${dirname(path)}/${name}.vmx` }),
          numCPUs: numCpus,
          memoryMB: memoryMb,
          deviceChange: [
            virtualDeviceConfigSpec({
              operation: 'add',
              device: paraVirtualScsiController({ key: controllerKey, busNumber: 0, sharedBus: 'noSharing' }),
            }),
            virtualDeviceConfigSpec({
              operation: 'add',
              // no `fileOperation`: the file already exists and must be used as is
              device: virtualDisk({
                key: -1,
                backing: virtualDiskFlatVer2BackingInfo({ fileName, diskMode: 'persistent' }),
                controllerKey,
                unitNumber: 0,
                // mandatory in the schema, the host reads the capacity from the file
                capacityInKB: 0,
              }),
            }),
            virtualDeviceConfigSpec({
              operation: 'add',
              device: virtualVmxnet3({
                key: -2,
                backing: virtualEthernetCardNetworkBackingInfo({ deviceName: network }),
                connectable: virtualDeviceConnectInfo({
                  startConnected: true,
                  allowGuestControl: true,
                  connected: true,
                }),
                addressType: 'generated',
              }),
            }),
          ],
          extraConfig: Object.entries(extraConfig).map(([key, value]) => optionValue(key, value)),
        }),
        pool: moRef('ResourcePool', resourcePoolId),
        host: moRef('HostSystem', hostId),
      },
      { signal, timeout }
    )
    const vmId = refOf(result)
    info('VM created', { fileName, hostId, name, vmId })
    return vmId
  }

  /**
   * Hard resets a running VM, making its guest reboot.
   *
   * Unlike a powerOff/powerOn pair this keeps the VM powered on as far as the hypervisor is
   * concerned, so the vmdk files are never closed: a snapshot delta keeps the CID it was
   * created with. Useful to make a guest write to its active disk without altering the
   * identity of the disks of the chain.
   *
   * @param {string} vmId - id of the VM, must be powered on
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} the `info` of the successful task
   */
  async reset(vmId, { signal, timeout = 5 * 60e3 } = {}) {
    return this.#runTask('ResetVM_Task', { _this: vmId }, { signal, timeout })
  }

  /**
   * Removes every snapshot of a VM, consolidating their content into the base disks.
   *
   * @param {string} vmId - id of the VM
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms, consolidating the deltas of a large disk takes as
   * long as it takes
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} the `info` of the successful task
   */
  async removeAllSnapshots(vmId, { signal, timeout = 6 * 3600e3 } = {}) {
    return this.#runTask('RemoveAllSnapshots_Task', { _this: vmId, consolidate: true }, { signal, timeout })
  }

  /**
   * Takes a snapshot of a VM, without its memory.
   *
   * @param {string} vmId - id of the VM
   * @param {string} name
   * @param {string} description
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} the `info` of the successful task
   */
  async snapshot(vmId, name, description, { signal, timeout = 30 * 60e3 } = {}) {
    // not `CreateSnapshotEx_Task`: it only exists since vSphere 8 (absent from the WSDL of older
    // hosts), and its only addition, the quiesce spec, is not used
    return this.#runTask(
      'CreateSnapshot_Task',
      { _this: vmId, name, description, memory: false, quiesce: false },
      { signal, timeout }
    )
  }

  /**
   * Removes a single snapshot, its children are kept, and consolidates its disks.
   *
   * @param {string} snapshotId - id of the snapshot, e.g. the `result` of {@link snapshot}
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<object>} the `info` of the successful task
   */
  async removeSnapshot(snapshotId, { signal, timeout = 30 * 60e3 } = {}) {
    return this.#runTask(
      'RemoveSnapshot_Task',
      { _this: snapshotId, removeChildren: false, consolidate: true },
      { signal, timeout }
    )
  }

  /**
   * Turns the change tracking (CBT) of a VM on, when it is not already.
   *
   * The host only starts tracking when the disks are next opened, e.g. by a snapshot, running or
   * not: until then it has no tracking file to answer from, and a snapshot taken before carries no
   * `changeId`, no delta can be computed from it.
   *
   * @param {string} vmId - id of the VM
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<boolean>} whether this call turned the tracking on
   */
  async enableChangeTracking(vmId, { signal, timeout = 5 * 60e3 } = {}) {
    const enabled = await this.#retrieveProperty('VirtualMachine', vmId, 'config.changeTrackingEnabled', {
      signal,
    }).catch(error => {
      // absent when the VM has never been tracked
      if (error.code !== 'NO_PROPERTY') {
        throw error
      }
    })
    if (isTrue(enabled)) {
      return false
    }

    await this.#runTask(
      'ReconfigVM_Task',
      { _this: vmId, spec: virtualMachineConfigSpec({ changeTrackingEnabled: true }) },
      { signal, timeout }
    )
    info('change tracking enabled', { vmId })
    return true
  }

  /**
   * Attaches an existing vmdk to a VM, powered on or not, without ever writing to it.
   *
   * The disk is attached in `independent_nonpersistent` mode: the guest sees a writable disk, but its
   * writes go to a redo log next to the VM, dropped on detach or power off. Whether the VM can open
   * the file (datastore reachable from its host, file not locked by another running VM) is not
   * checked here: the host refuses the reconfiguration and the task fails with its fault.
   *
   * Without a slot, the first free unit of the SCSI controllers of the VM is used, the controller
   * sitting on the lowest bus first. Two concurrent attachments to the same VM may pick the same
   * one, the second then fails.
   *
   * Without a slot, a file which is already attached this way is not attached again, its slot is
   * returned: the host would accept it a second time, leaving the first one behind for ever when it
   * comes from a caller which could not detach it.
   *
   * @param {string} vmId - id of the VM
   * @param {string} fileName - datastore path of the descriptor, e.g. `[datastore1] vm/vm.vmdk`
   * @param {object} [options]
   * @param {number} [options.controllerKey] - key of the controller, with `unitNumber`
   * @param {number} [options.unitNumber]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<{ controllerKey: number, deviceKey: number, unitNumber: number }>} what
   * {@link detachDisk} expects
   */
  async attachDisk(vmId, fileName, { controllerKey, unitNumber, signal, timeout = 5 * 60e3 } = {}) {
    if ((controllerKey === undefined) !== (unitNumber === undefined)) {
      const error = new Error('controllerKey and unitNumber go together')
      error.code = 'INVALID_SLOT'
      throw error
    }

    let slot = { controllerKey, unitNumber }
    if (controllerKey === undefined) {
      const devices = await this.#retrieveProperty('VirtualMachine', vmId, 'config.hardware.device', { signal })
      const attached = this.#findDiskBackedBy(devices, fileName)
      if (attached?.backing?.diskMode === READ_ONLY_DISK_MODE) {
        info('disk already attached', { fileName, vmId })
        return {
          controllerKey: Number(attached.controllerKey),
          deviceKey: Number(attached.key),
          unitNumber: Number(attached.unitNumber),
        }
      }
      slot = findFreeScsiSlot(devices)
    }
    if (slot === undefined) {
      const error = new Error(`no free SCSI slot on the VM ${vmId}`)
      error.code = 'NO_FREE_SLOT'
      error.vmId = vmId
      throw error
    }

    await this.#runTask(
      'ReconfigVM_Task',
      {
        _this: vmId,
        spec: virtualMachineConfigSpec({
          deviceChange: [
            virtualDeviceConfigSpec({
              operation: 'add',
              // no `fileOperation`: the file already exists and must be used as is
              device: virtualDisk({
                // a negative key names a device which does not exist yet, the host assigns the real one
                key: -1,
                backing: virtualDiskFlatVer2BackingInfo({ fileName, diskMode: READ_ONLY_DISK_MODE }),
                controllerKey: slot.controllerKey,
                unitNumber: slot.unitNumber,
                // mandatory in the schema, the host reads the capacity from the file
                capacityInKB: 0,
              }),
            }),
          ],
        }),
      },
      { signal, timeout }
    )

    // the task does not tell which key the host assigned
    const devices = await this.#retrieveProperty('VirtualMachine', vmId, 'config.hardware.device', { signal })
    const attached = asArray(devices?.VirtualDevice).find(
      device =>
        isVirtualDisk(device) &&
        Number(device.controllerKey) === slot.controllerKey &&
        Number(device.unitNumber) === slot.unitNumber
    )
    if (attached === undefined || attached.backing?.fileName !== fileName) {
      const error = new Error(`the disk ${fileName} is not on the VM ${vmId} after its attachment`)
      error.code = 'DISK_NOT_ATTACHED'
      error.vmId = vmId
      throw error
    }
    info('disk attached', { fileName, vmId, ...slot })
    return { ...slot, deviceKey: Number(attached.key) }
  }

  /**
   * Whether a vmdk can be given to a VM by {@link attachDisk}, on any kind of datastore: local, shared
   * or vSAN all come down to whether the host the VM runs on mounts the datastore.
   *
   * What is checked:
   * - the datastore is accessible
   * - the host of the VM mounts it, and can reach it
   *
   * The file itself is not looked at: its path comes from the inventory, and reading it could take
   * a lock of its own. Nor is its lock: a disk of a snapshot or of a stopped VM can always be
   * opened. A failure to ask the host is thrown, it is not an answer about the disk, and so is a
   * path which is not a datastore path (`INVALID_PATH`) or on a datastore unknown to the host
   * (`DATASTORE_NOT_FOUND`): it is a bug, or an inventory read before the datastore was added.
   *
   * @param {string} vmId - id of the VM
   * @param {string} fileName - datastore path of the descriptor, e.g. `[datastore1] vm/vm.vmdk`
   * @param {object} [options]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<AttachableDisk | UnattachableDisk>}
   */
  async checkDiskAttachable(vmId, fileName, { signal } = {}) {
    await this.#connected
    const { datastoreId, datastoreName } = this.#findDatastore(fileName)

    const [hostId, summary, mounts] = await Promise.all([
      this.#retrieveProperty('VirtualMachine', vmId, 'runtime.host', { signal }),
      this.#retrieveProperty('Datastore', datastoreId, 'summary', { signal }),
      this.#retrieveProperty('Datastore', datastoreId, 'host', { signal }),
    ])

    const datastoreType = summary?.type
    const shared = isTrue(summary?.multipleHostAccess)
    const unattachable = (code, reason) => ({ attachable: false, code, reason, datastoreType, shared })

    if (!isTrue(summary?.accessible)) {
      return unattachable(
        'DATASTORE_INACCESSIBLE',
        `the datastore ${datastoreName} is not accessible: ${summary?.inaccessibleReason ?? 'unknown reason'}`
      )
    }

    if (!reachingHostIds(mounts).has(hostId)) {
      // the reason of a host which mounts the datastore but cannot reach it
      const mountInfo = asArray(mounts?.DatastoreHostMount).find(
        ({ key }) => (key?.$value ?? key) === hostId
      )?.mountInfo
      return unattachable(
        'DATASTORE_NOT_MOUNTED',
        mountInfo === undefined
          ? `the host ${hostId} of the VM ${vmId} does not mount the datastore ${datastoreName}`
          : `the host ${hostId} of the VM ${vmId} cannot reach the datastore ${datastoreName}: ${mountInfo.inaccessibleReason ?? 'unknown reason'}`
      )
    }

    return { attachable: true, datastoreType, shared }
  }

  /**
   * The hosts on which a VM can be given every one of these disks by {@link attachDisk}.
   *
   * A host qualifies when it mounts, and can reach, the datastore of each disk. As in
   * {@link checkDiskAttachable}, neither the files nor their locks are looked at. Whether the host is
   * connected, or in maintenance, is not either: it only tells where the disks can be read from.
   *
   * @param {ReadonlyArray<string>} fileNames - datastore paths of the descriptors, e.g.
   * `[datastore1] vm/vm.vmdk`
   * @param {object} [options]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<string[]>} managed object references of the hosts, e.g. `host-12`. Empty when
   * no host reaches all the datastores, which includes a datastore which is not accessible
   */
  async listHostsAbleToAttach(fileNames, { signal } = {}) {
    await this.#connected

    // the disks of a VM usually share a few datastores, each is only asked once
    const datastoreIds = new Set(fileNames.map(fileName => this.#findDatastore(fileName).datastoreId))

    if (datastoreIds.size === 0) {
      // nothing to attach: any host will do
      return Object.keys(await this.search('HostSystem', ['name']))
    }

    const reachingHostsByDatastore = []
    await asyncEach(
      datastoreIds,
      async datastoreId => {
        const [summary, mounts] = await Promise.all([
          this.#retrieveProperty('Datastore', datastoreId, 'summary', { signal }),
          this.#retrieveProperty('Datastore', datastoreId, 'host', { signal }),
        ])
        reachingHostsByDatastore.push(isTrue(summary?.accessible) ? reachingHostIds(mounts) : new Set())
      },
      { concurrency: DATASTORE_CONCURRENCY, signal }
    )

    const [first, ...others] = reachingHostsByDatastore
    return [...first].filter(hostId => others.every(hostIds => hostIds.has(hostId)))
  }

  /**
   * Detaches a disk from a VM, keeping its file.
   *
   * Any disk can be detached, not only one from {@link attachDisk}: removing the system disk of a
   * running guest is the business of the caller. For a disk attached by {@link attachDisk}, the
   * writes of the guest are dropped with it.
   *
   * @param {string} vmId - id of the VM
   * @param {number} deviceKey - key of the VirtualDisk, as returned by {@link attachDisk}
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<void>}
   */
  async detachDisk(vmId, deviceKey, { signal, timeout = 5 * 60e3 } = {}) {
    const devices = await this.#retrieveProperty('VirtualMachine', vmId, 'config.hardware.device', { signal })
    const disk = asArray(devices?.VirtualDevice).find(device => Number(device.key) === deviceKey)
    if (!isVirtualDisk(disk)) {
      const error = new Error(`the VM ${vmId} has no disk ${deviceKey}`)
      error.code = 'NO_SUCH_DISK'
      error.vmId = vmId
      throw error
    }

    await this.#runTask(
      'ReconfigVM_Task',
      {
        _this: vmId,
        spec: virtualMachineConfigSpec({
          deviceChange: [
            virtualDeviceConfigSpec({
              operation: 'remove',
              // never a `fileOperation`: `destroy` would delete the file from the datastore
              device: virtualDisk({
                key: deviceKey,
                controllerKey: Number(disk.controllerKey),
                unitNumber: Number(disk.unitNumber),
                capacityInKB: Number(disk.capacityInKB ?? 0),
              }),
            }),
          ],
        }),
      },
      { signal, timeout }
    )
    info('disk detached', { deviceKey, fileName: disk.backing?.fileName, vmId })
  }

  /**
   * Reads one property of one managed object.
   *
   * Goes through the WSDL, and returns the value in the same shape as {@link search}.
   *
   * @param {string} type - type of the object, e.g. `VirtualMachine`
   * @param {string} id - managed object reference of the object
   * @param {string} path - property path, e.g. `config.hardware.device`
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<unknown>}
   */
  async #retrieveProperty(type, id, path, { timeout, signal } = {}) {
    signal?.throwIfAborted()
    await this.#vimClient.connect()
    const propertyCollector = this.#vimClient.serviceContent.propertyCollector

    const result = await this.#vimClient.call(
      'RetrievePropertiesEx',
      {
        _this: propertyCollector,
        specSet: [
          propertyFilterSpec({
            propSet: [propertySpec({ type, pathSet: [path] })],
            // the object itself, no container view to create and destroy
            objectSet: [objectSpec({ obj: moRef(type, id), skip: false })],
          }),
        ],
        options: retrieveOptions({}),
      },
      { timeout }
    )

    const returnval = result?.returnval
    if (returnval?.token !== undefined) {
      // a single property of a single object always fits in one page, but a retrieval left open
      // would keep its results on the server
      await this.#vimClient
        .call('CancelRetrievePropertiesEx', { _this: propertyCollector, token: returnval.token })
        .catch(error => warn('failed to cancel the property retrieval', { error, token: returnval.token }))
    }

    const property = asArray(asArray(returnval?.objects)[0]?.propSet).find(({ name }) => name === path)
    if (property === undefined) {
      // the object may have been deleted since it was listed
      const error = new Error(`can't get ${path} of object ${id} (Type: ${type})`)
      error.code = 'NO_PROPERTY'
      throw error
    }

    return normalizeSoapValue(property.val)
  }

  /**
   * Touches the session on the host so that it does not expire.
   *
   * A vim25 session is dropped after 30 minutes without a call by default, and an import spends
   * hours moving data outside of the WSDL. `CurrentTime` is the cheapest call which refreshes it:
   * the keep-alive used to read the whole `config` of a VM instead.
   *
   * Only the session of the WSDL is concerned. The HTTP session used to download from a datastore
   * carries its own cookies, and recovers on its own: a 401 drops them and the retry authenticates
   * again.
   *
   * @param {object} [options]
   * @param {number} [options.timeout] - in ms
   * @returns {Promise<void>}
   */
  async keepAlive({ timeout } = {}) {
    await this.#vimClient.call('CurrentTime', { _this: 'ServiceInstance' }, { timeout })
  }

  /**
   * SHA-256 fingerprint of the certificate of the host, as vectura's `--thumbprint` expects it.
   *
   * Memoized: it used to be computed again for every disk export, with two openssl processes every
   * time.
   *
   * @returns {Promise<string>}
   */
  async getServerThumbprint() {
    return (this.#thumbprint ??= this.#computeServerThumbprint().catch(error => {
      // a transient failure must not be memoized
      this.#thumbprint = undefined
      throw error
    }))
  }

  #computeServerThumbprint() {
    // the host may carry a port, e.g. `esxi.example:8443`, since it is used as the host of an url
    const { hostname, port } = new URL(`https://${this.#host}`)
    return getCertificateThumbprint(hostname.replace(/^\[|\]$/g, ''), port === '' ? {} : { port: Number(port) })
  }

  /**
   * Settings of an `NbdStdioClient` reading one disk of a VM through vectura.
   *
   * Nothing is started here: `vectura serve` speaks NBD on its own standard streams, so one process
   * serves exactly one client, and the client is what spawns it, kills it on `disconnect()` and
   * restarts it when a read is retried. The caller passes these settings, and `NbdStdioClient` as
   * the `ClientClass`, to `NbdDisk`.
   *
   * @param {string} vmId
   * @param {string} diskPath - `[datastore] dir/disk.vmdk`
   * @param {object} [options]
   * @param {string} [options.compression] - `skipz`, `zlib` or `none`, vectura defaults to `skipz`
   * @param {number} [options.depth] - host reads in flight, 1 to 32, vectura defaults to 16
   * @returns {Promise<{ args: Array<string>, command: string, env: object, exportname: string }>}
   */
  async getVecturaSpawnSettings(vmId, diskPath, { compression, depth } = {}) {
    return {
      command: VECTURA_BIN,
      args: formatVecturaArgs({
        compression,
        depth,
        diskPath,
        host: this.#host,
        thumbprint: await this.getServerThumbprint(),
        user: this.#user,
        vmId,
      }),
      // vectura reads the password from there and nowhere else: never a flag, never a file, so it
      // cannot be read from the command line of the process
      env: { ...process.env, VECTURA_PASSWORD: this.#password },
      // vectura serves a single unnamed export, the disk is already named by `--disk`
      exportname: '',
    }
  }

  /**
   * Runs one `QueryChangedDiskAreas`.
   *
   * @param {string} vmId
   * @param {object} options
   * @param {string} options.changeId - `*` for every block the host has ever seen written, or the
   * `changeId` of the snapshot the delta is computed from
   * @param {number} options.deviceKey - key of the VirtualDisk
   * @param {number} options.startOffset - in bytes, where the answer must start
   * @param {string} [options.snapshotId] - the state to read, mandatory when the VM is powered on
   * @returns {Promise<{ changedArea: unknown, length: unknown, startOffset: unknown }>} the
   * `DiskChangeInfo` of the host, its numbers still unchecked
   */
  async #queryChangedDiskAreas(vmId, { changeId, deviceKey, snapshotId, startOffset }) {
    const result = await this.#vimClient.call(
      'QueryChangedDiskAreas',
      queryChangedDiskAreasArgs({
        _this: vmId,
        snapshot: snapshotId === undefined ? undefined : moRef('VirtualMachineSnapshot', snapshotId),
        deviceKey,
        startOffset,
        changeId,
      })
    )

    const returnval = result?.returnval
    if (returnval === undefined) {
      // every other outcome is a fault, this one would silently become an empty map
      const error = new Error(`QueryChangedDiskAreas answered nothing for the disk ${deviceKey} of ${vmId}`)
      error.code = 'NO_DATA_MAP'
      throw error
    }
    return returnval
  }

  /**
   * Every changed area of a disk, asking again until the answers cover its whole capacity.
   *
   * @param {string} vmId
   * @param {object} options
   * @param {number} options.capacity - of the disk, in bytes
   * @param {string} options.changeId
   * @param {number} options.deviceKey
   * @param {string} [options.snapshotId]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<Array<{ length: number, offset: number, type: number }>>}
   */
  async #getChangedAreas(vmId, { capacity, changeId, deviceKey, signal, snapshotId }) {
    const areas = []
    let covered = 0

    for (let query = 0; covered < capacity; query++) {
      signal?.throwIfAborted()

      if (query >= MAX_CBT_QUERIES) {
        const error = new Error(`the host did not describe the whole disk ${deviceKey} of ${vmId} in ${query} queries`)
        error.code = 'NO_DATA_MAP'
        throw error
      }

      const answer = await this.#queryChangedDiskAreas(vmId, {
        changeId,
        deviceKey,
        snapshotId,
        startOffset: covered,
      })

      const length = Number(answer.length)
      // an answer which does not move forward would loop until the cap, and one which moves
      // backwards would describe a region twice: both would build a map which is not the disk
      if (!(length > 0)) {
        const error = new Error(`the host described ${length} byte of the disk ${deviceKey} of ${vmId}`)
        error.code = 'NO_DATA_MAP'
        throw error
      }

      for (const area of asArray(answer.changedArea)) {
        const offset = Number(area.start)
        const areaLength = Number(area.length)
        // the areas are sorted and disjoint, and `NbdDisk` relies on it: a map which is not would
        // be read out of order, or twice
        const previous = areas[areas.length - 1]
        const overlaps = previous !== undefined && offset < previous.offset + previous.length
        if (!(areaLength > 0) || offset < 0 || offset + areaLength > capacity || overlaps) {
          const error = new Error(
            `the host described the area [${offset}, ${offset + areaLength}) of the disk ${deviceKey} of ${vmId}, which does not fit a disk of ${capacity} bytes`
          )
          error.code = 'NO_DATA_MAP'
          throw error
        }
        areas.push({ offset, length: areaLength, type: 0 })
      }

      covered = Number(answer.startOffset) + length
    }

    return areas
  }

  /**
   * The VirtualDisk of a VM which is backed by a given file.
   *
   * The file is what the caller already names, so no new argument has to be threaded through the
   * chain to reach the `deviceKey` the change tracking is addressed by.
   *
   * @param {unknown} devices - value of `config.hardware.device`
   * @param {string} fileName - e.g. `[datastore1] vm/vm-000001.vmdk`
   * @returns {object | undefined}
   */
  #findDiskBackedBy(devices, fileName) {
    return asArray(devices?.VirtualDevice).find(
      device => isVirtualDisk(device) && device.backing?.fileName === fileName
    )
  }

  /**
   * Everything the change tracking of a VM is addressed by, read once for all of its disks.
   *
   * None of it is per disk: resolving it inside {@link getDataMap} meant one round trip per disk
   * and per snapshot, all issued at the same time, for answers which are identical. A caller
   * importing several disks reads it once and hands it over.
   *
   * @param {string} vmId
   * @param {object} [options]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<ChangeTracking>} opaque, to be handed back to {@link getDataMap}
   */
  async getChangeTracking(vmId, { signal } = {}) {
    const [devices, powerState, snapshotInfo] = await Promise.all([
      this.#retrieveProperty('VirtualMachine', vmId, 'config.hardware.device', { signal }),
      this.#retrieveProperty('VirtualMachine', vmId, 'runtime.powerState', { signal }),
      // a VM without any snapshot has no such property
      this.#retrieveProperty('VirtualMachine', vmId, 'snapshot', { signal }).catch(error => {
        if (error.code !== 'NO_PROPERTY') {
          throw error
        }
      }),
    ])

    const snapshotIds = collectSnapshotIds(snapshotInfo?.rootSnapshotList)
    const snapshotDevices = new Map()
    await asyncEach(
      snapshotIds,
      async snapshotId => {
        // a snapshot holds the disks as they were when it was taken, which is both where a
        // changeId is published and how a state older than the live disk is named
        snapshotDevices.set(
          snapshotId,
          await this.#retrieveProperty('VirtualMachineSnapshot', snapshotId, 'config.hardware.device', { signal })
        )
      },
      { concurrency: DESCRIPTOR_CONCURRENCY, signal }
    )

    return {
      currentSnapshotId: snapshotInfo?.currentSnapshot?.$value ?? snapshotInfo?.currentSnapshot,
      devices,
      powerState,
      snapshotDevices,
      snapshotIds,
    }
  }

  /**
   * Whether the change tracking of a VM already answers for every disk a transfer would read, in
   * which case no snapshot is needed to start it.
   *
   * - powered on: the disks are read up to the current snapshot, which must have recorded a
   *   `changeId` for each of them, the precondition of the delta which follows
   * - powered off: the host is asked for every used block of each disk. It answers the same
   *   FileFault whether the tracking was never started, or reset: a snapshot cures both
   *
   * An independent disk is left out: it is never snapshotted, so a snapshot cannot start its tracking.
   *
   * @param {string} vmId - id of the VM, its change tracking enabled
   * @param {object} [options]
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<boolean>}
   */
  async isChangeTrackingReady(vmId, { signal } = {}) {
    const { currentSnapshotId, devices, powerState, snapshotDevices } = await this.getChangeTracking(vmId, { signal })
    const isSnapshotted = device => isVirtualDisk(device) && !device.backing?.diskMode?.startsWith('independent')

    if (powerState !== 'poweredOff') {
      if (currentSnapshotId === undefined) {
        // a powered on VM can only be asked through a snapshot
        return false
      }
      const snapshotDisks = asArray(snapshotDevices.get(currentSnapshotId)?.VirtualDevice).filter(isSnapshotted)
      return snapshotDisks.every(disk => disk.backing?.changeId !== undefined)
    }

    for (const disk of asArray(devices?.VirtualDevice).filter(isSnapshotted)) {
      signal?.throwIfAborted()
      try {
        // the first answer is enough: a disk which is not tracked fails at once, no need to walk it
        await this.#queryChangedDiskAreas(vmId, { changeId: '*', deviceKey: Number(disk.key), startOffset: 0 })
      } catch (error) {
        signal?.throwIfAborted()
        info('the change tracking does not answer for a disk', { deviceKey: disk.key, error, vmId })
        return false
      }
    }
    return true
  }

  /**
   * Blocks of a disk to read, from the change tracking of the host.
   *
   * Needs nothing installed and no disk export: one call answers from the `-ctk.vmdk` the host
   * maintains. Two questions, the same call:
   * - without `baseDiskPath`, every block the disk has ever used, across the whole chain
   * - with it, only the blocks written since the disk a previous import already read
   *
   * @param {string} vmId
   * @param {string} datastoreName
   * @param {string} diskPath - path of the disk being read, in its datastore
   * @param {object} [options]
   * @param {string} [options.baseDiskPath] - path of the disk a previous import read
   * @param {ChangeTracking | null} [options.changeTracking] - from {@link getChangeTracking}, read
   * here when the caller has none. `null` when the caller read it itself and the host did not
   * answer: asking again, once per disk, would only repeat the same failure
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<Array<{ length: number, offset: number, type: number }>>}
   */
  async #getDataMapFromCbt(vmId, datastoreName, diskPath, { baseDiskPath, changeTracking, signal } = {}) {
    if (changeTracking === null) {
      const error = new Error(`the change tracking of the VM ${vmId} could not be read`)
      error.code = 'NO_DATA_MAP'
      throw error
    }

    const { currentSnapshotId, devices, powerState, snapshotDevices, snapshotIds } =
      changeTracking ?? (await this.getChangeTracking(vmId, { signal }))

    // the disk to describe, and the state it must be described at
    const fileName = `[${datastoreName}] ${diskPath}`
    let disk = this.#findDiskBackedBy(devices, fileName)
    let snapshotId
    if (disk !== undefined) {
      // the live disk of the VM. A powered on VM is only described through a snapshot: without one
      // the host answers the same FileFault as a disk which is not tracked at all
      if (powerState !== 'poweredOff') {
        snapshotId = currentSnapshotId
        if (snapshotId === undefined) {
          const error = new Error(`the VM ${vmId} is ${powerState} and has no current snapshot to read`)
          error.code = 'NO_DATA_MAP'
          throw error
        }
      }
    } else {
      // an older state of the chain, e.g. the pass which reads a running VM up to its last
      // snapshot: that snapshot is both where the disk is named and what the host must describe
      for (const id of snapshotIds) {
        const found = this.#findDiskBackedBy(snapshotDevices.get(id), fileName)
        if (found !== undefined) {
          disk = found
          snapshotId = id
          break
        }
      }
    }

    if (disk === undefined) {
      const error = new Error(`no disk of the VM ${vmId}, nor of its snapshots, is backed by ${diskPath}`)
      error.code = 'NO_DATA_MAP'
      throw error
    }

    const deviceKey = Number(disk.key)
    const capacity = Number(disk.capacityInKB) * 1024
    if (!(capacity > 0)) {
      // the loop would have nothing to compare its progress to, and would answer a map of a disk
      // whose size it does not know
      const error = new Error(`the disk ${deviceKey} of the VM ${vmId} reports a capacity of ${capacity} bytes`)
      error.code = 'NO_DATA_MAP'
      throw error
    }

    let changeId = '*'
    if (baseDiskPath !== undefined) {
      const baseFileName = `[${datastoreName}] ${baseDiskPath}`
      for (const id of snapshotIds) {
        // a disk which was not tracked when the snapshot was taken carries no changeId at all,
        // which is exactly the precondition of a delta
        const recorded = this.#findDiskBackedBy(snapshotDevices.get(id), baseFileName)?.backing?.changeId
        if (recorded !== undefined) {
          changeId = recorded
          break
        }
      }
      if (changeId === '*') {
        // `*` here would answer the whole disk, and the caller asked for what changed since a
        // point in time it already imported: silently transferring everything is not that
        const error = new Error(`no changeId was recorded for ${baseDiskPath}, it was not tracked when snapshotted`)
        error.code = 'NO_CHANGE_ID'
        throw error
      }
    }

    const start = Date.now()
    const areas = await this.#getChangedAreas(vmId, { capacity, changeId, deviceKey, signal, snapshotId })

    info('got the data map from the change tracking of the host', {
      blocks: areas.length,
      bytes: areas.reduce((total, { length }) => total + length, 0),
      diskPath,
      full: baseDiskPath === undefined,
      seconds: Math.round((Date.now() - start) / 1000),
      vmId,
    })

    return areas
  }

  async #readRange(datastoreName, path, start, length, signal) {
    // an HTTP range is inclusive: asking for `0-512` reads 513 bytes
    const res = await this.download(datastoreName, path, { range: `${start}-${start + length - 1}`, signal })
    return Buffer.from(await res.arrayBuffer())
  }

  async #getDataMapFromCowd(datastoreName, diskPath, signal) {
    const descriptor = await this.#readRange(datastoreName, diskPath, 0, DESCRIPTOR_READ_LENGTH, signal)
    let fileName
    try {
      fileName = parseVmdk(descriptor.toString('utf8')).fileName
    } catch (error) {
      // this is the fallback of a failure: an assertion error here would hide the real problem
      const wrapped = new Error(`can't read the descriptor of ${diskPath}`)
      wrapped.code = 'NO_DATA_MAP'
      wrapped.cause = error
      throw wrapped
    }

    const extentPath = diskPath.split('/').slice(0, -1).concat(fileName).join('/')

    const geometry = parseCowdHeader(await this.#readRange(datastoreName, extentPath, 0, COWD_HEADER_LENGTH, signal))
    const { grainDirectoryOffset, numGdEntries } = geometry

    const grainDirectory = await this.#readRange(
      datastoreName,
      extentPath,
      grainDirectoryOffset,
      numGdEntries * 4,
      signal
    )

    return grainDirectoryToDataMap(grainDirectory, geometry)
  }

  /**
   * Blocks of a disk which hold data, used to read only what the disk uses.
   *
   * The change tracking of the host answers both questions and is asked first: it is a documented
   * call every backup product has leaned on for years. When it refuses, the metadata of the delta
   * is read straight from the datastore, which is the only other source left — vectura serves the
   * disk and nothing else, there is no block map to ask it for.
   *
   * @param {string} vmId
   * @param {string} datastoreName
   * @param {string} diskPath - path of the disk in its datastore
   * @param {object} [options]
   * @param {string} [options.baseDiskPath] - path of the disk a previous import already read. With
   * it the answer is the delta since that point in time, without it every block the disk uses
   * @param {ChangeTracking | null} [options.changeTracking] - from {@link getChangeTracking}. A
   * caller importing several disks of the same VM reads it once, this method reads its own
   * otherwise, and `null` says the caller already found that the host does not answer
   * @param {AbortSignal} [options.signal]
   * @returns {Promise<Array<{ length: number, offset: number, type: number }> | undefined>}
   * `undefined` when no map could be built for a whole disk, the caller then reads it to find out
   */
  async getDataMap(vmId, datastoreName, diskPath, { baseDiskPath, changeTracking, signal } = {}) {
    try {
      return await this.#getDataMapFromCbt(vmId, datastoreName, diskPath, { baseDiskPath, changeTracking, signal })
    } catch (error) {
      signal?.throwIfAborted()
      // the host answers the same FileFault whether the disk is not tracked, the changeId is
      // unknown or the tracking was reset: none of them can be told apart, and all of them are
      // answered by reading the disk itself
      warn('error while getting the data map from the change tracking', { baseDiskPath, diskPath, error, vmId })
    }

    if (baseDiskPath === undefined) {
      // the metadata of a delta describes a single link of the chain, which is not the disk being
      // read: handing it over as the map of a whole disk would drop everything the parents hold.
      // Reading the disk is the only other answer
      return undefined
    }

    return this.#getDataMapFromCowd(datastoreName, diskPath, signal)
  }
}
