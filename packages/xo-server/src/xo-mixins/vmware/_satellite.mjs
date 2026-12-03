// A satellite is a VM of the VMware infrastructure the disks of the VMs to import are attached to,
// read-only: XO reads them over NBD, through an SSH session on the satellite. Its image and what it
// expects are those of `@xen-orchestra/v2v-satellite`.
//
// XO keeps no record of its satellites: one is a VM whose annotation carries the fingerprint of the
// SSH keys of this XO.

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { createLogger } from '@xen-orchestra/log'
import { Task } from '@xen-orchestra/mixins/Tasks.mjs'
import { limitConcurrency } from 'limit-concurrency-decorator'
import { Disposable } from 'promise-toolbox'

const { warn } = createLogger('xo:mixins:vmware:satellite')

const execFileAsync = promisify(execFile)

// what the image was validated with
const SATELLITE_CPUS = 2
const SATELLITE_MEMORY_MB = 1024

// how long the server of the image may stay silent, in ms
const IMAGE_IDLE_TIMEOUT = 5 * 60e3

// how long a satellite whose address is known is given to answer on SSH, in ms
const SSH_READY_TIMEOUT = 3 * 60e3

// every satellite is given the same host key, known under this name whatever its address
const HOST_KEY_ALIAS = 'xo-satellite'

const MARKER_RE = /^xo-satellite:(\S+)$/m

/**
 * The SSH keys of this XO for its satellites, and the files the `ssh` client reads them from.
 *
 * @typedef {object} SatelliteIdentity
 * @property {string} authorizedKey - public key XO logs in with, the only one a satellite accepts
 * @property {string} fingerprint - of the two public keys: what tells a satellite of this XO
 * @property {string} hostPrivateKey - host key given to every satellite
 * @property {string} hostPublicKey
 * @property {string} identityFile - private key XO logs in with
 * @property {string} knownHostsFile
 */

/**
 * A satellite which answers on SSH.
 *
 * @typedef {object} Satellite
 * @property {string} address
 * @property {string} lockKey - what its reconfigurations are serialized on
 * @property {string} vmId - id of its VM on the source
 */

// one at a time for a given key: the search for a satellite of a source, which may end in
// deploying one, and the reconfigurations of a satellite, which choose a free slot
const locks = new Map()
function withLock(key, fn) {
  let lock = locks.get(key)
  if (lock === undefined) {
    lock = limitConcurrency(1)(fn => fn())
    locks.set(key, lock)
  }
  return lock(fn)
}

// when several satellites can read the disks of a VM, each import takes the next one
let nextSatellite = 0

/**
 * Reads the keys of this XO for its satellites, generating them on first use.
 *
 * They are files because the `ssh` client reads them from there. Deleting the folder makes XO
 * generate new ones: the existing satellites, which do not know them, are no longer used.
 *
 * @param {string} dir
 * @returns {Promise<SatelliteIdentity>}
 */
export async function getSatelliteIdentity(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const identityFile = join(dir, 'id_ed25519')
  const hostKeyFile = join(dir, 'host_ed25519')
  for (const file of [identityFile, hostKeyFile]) {
    const exists = await access(file).then(
      () => true,
      () => false
    )
    if (!exists) {
      await execFileAsync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', HOST_KEY_ALIAS, '-f', file])
    }
  }

  const [authorizedKey, hostPrivateKey, hostPublicKey] = await Promise.all([
    readFile(identityFile + '.pub', 'utf8'),
    readFile(hostKeyFile, 'utf8'),
    readFile(hostKeyFile + '.pub', 'utf8'),
  ])
  const knownHostsFile = join(dir, 'known_hosts')
  await writeFile(knownHostsFile, `${HOST_KEY_ALIAS} ${hostPublicKey}`)

  return {
    authorizedKey: authorizedKey.trim(),
    fingerprint: createHash('sha256').update(authorizedKey).update(hostPublicKey).digest('hex').slice(0, 16),
    hostPrivateKey,
    hostPublicKey: hostPublicKey.trim(),
    identityFile,
    knownHostsFile,
  }
}

/**
 * The cloud-init user data of a satellite: the key XO logs in with, and the host key XO expects.
 *
 * @param {SatelliteIdentity} identity
 * @returns {string}
 */
export function buildSatelliteUserData({ authorizedKey, hostPrivateKey, hostPublicKey }) {
  // JSON is YAML
  return `#cloud-config\n${JSON.stringify({
    ssh_authorized_keys: [authorizedKey],
    ssh_keys: { ed25519_private: hostPrivateKey, ed25519_public: hostPublicKey },
  })}\n`
}

/**
 * Arguments of the `ssh` client for a session on a satellite.
 *
 * @param {SatelliteIdentity} identity
 * @param {string} address
 * @param {ReadonlyArray<string>} [command]
 * @returns {string[]}
 */
function sshArgs({ identityFile, knownHostsFile }, address, command = []) {
  return [
    // nothing from the configuration of the user XO runs as
    '-F',
    '/dev/null',
    // no terminal: the session carries NBD
    '-T',
    '-i',
    identityFile,
    '-o',
    'IdentitiesOnly=yes',
    '-o',
    'BatchMode=yes',
    // only the host key XO gave to its satellites is accepted
    '-o',
    `UserKnownHostsFile=${knownHostsFile}`,
    '-o',
    `HostKeyAlias=${HOST_KEY_ALIAS}`,
    '-o',
    'StrictHostKeyChecking=yes',
    '-o',
    'ConnectTimeout=10',
    `xo@${address}`,
    ...command,
  ]
}

// the tools report an address before sshd listens, and nothing tells that XO can reach it
async function waitForSsh(identity, address, { signal }) {
  const deadline = Date.now() + SSH_READY_TIMEOUT
  for (;;) {
    // without a disk to serve the satellite refuses the session with the status 1, which is the
    // answer waited for: a connection which fails is the 255 of ssh
    const error = await execFileAsync('ssh', sshArgs(identity, address), { signal, timeout: 30e3 }).then(
      () => undefined,
      error => error
    )
    signal?.throwIfAborted()
    if (error?.code === 1 && error.stderr.includes('xo-satellite:')) {
      return
    }
    if (error?.code === 'ENOENT' || Date.now() >= deadline) {
      const sshError = new Error(`the satellite ${address} does not answer on SSH: ${error?.stderr ?? error?.message}`)
      sshError.code = 'SATELLITE_UNREACHABLE'
      sshError.address = address
      sshError.cause = error
      throw sshError
    }
    await delay(2e3, undefined, { signal })
  }
}

/**
 * Deploys a satellite on a host: uploads the vmdk of its image, then creates its VM.
 *
 * @returns {Promise<string>} id of the VM, powered off
 */
async function deploySatellite({ dataStore, esxi, hostId, httpRequest, identity, imageUrl, network, signal }) {
  const missing = [imageUrl === undefined && 'vmware.satellite.imageUrl', network === undefined && 'satellite.network']
    .filter(Boolean)
    .join(' and ')
  if (missing !== '') {
    const error = new Error(`a satellite has to be deployed on the host ${hostId}, which needs ${missing}`)
    error.code = 'SATELLITE_NOT_DEPLOYABLE'
    error.hostId = hostId
    throw error
  }

  // one per host and per XO: deploying again after a failure reuses the folder
  const name = `xo-v2v-satellite-${identity.fingerprint.slice(0, 8)}-${hostId}`
  return Task.run({ properties: { name: `deploying a satellite on the host ${hostId}`, hostId } }, async () => {
    const descriptor = await (await httpRequest(imageUrl, { signal, timeout: IMAGE_IDLE_TIMEOUT })).text()
    const descriptorName = basename(new URL(imageUrl).pathname)
    // the extent is fetched next to the descriptor which names it
    const extentName = /^RW \d+ VMFS "([^"/]+)"$/m.exec(descriptor)?.[1]
    if (extentName === undefined) {
      const error = new Error(`${imageUrl} is not the descriptor of a vmdk made of a single VMFS extent`)
      error.code = 'BAD_SATELLITE_IMAGE'
      throw error
    }

    await esxi.makeDirectory(dataStore, name)
    await esxi.upload(dataStore, `${name}/${descriptorName}`, descriptor, {
      signal,
      size: Buffer.byteLength(descriptor),
    })
    const extent = await httpRequest(new URL(extentName, imageUrl), { signal, timeout: IMAGE_IDLE_TIMEOUT })
    const size = Number(extent.headers.get('content-length'))
    if (!Number.isInteger(size) || size === 0) {
      await extent.body.cancel()
      const error = new Error(`the size of the extent ${extentName} of ${imageUrl} is unknown`)
      error.code = 'BAD_SATELLITE_IMAGE'
      throw error
    }
    await esxi.upload(dataStore, `${name}/${extentName}`, Readable.fromWeb(extent.body), { signal, size })

    return esxi.createVm(
      {
        name,
        annotation: `Xen Orchestra V2V satellite, the next line tells which XO it belongs to\nxo-satellite:${identity.fingerprint}`,
        hostId,
        fileName: `[${dataStore}] ${name}/${descriptorName}`,
        network,
        numCpus: SATELLITE_CPUS,
        memoryMb: SATELLITE_MEMORY_MB,
        extraConfig: {
          'guestinfo.userdata': Buffer.from(buildSatelliteUserData(identity)).toString('base64'),
          'guestinfo.userdata.encoding': 'base64',
        },
      },
      { signal }
    )
  })
}

/**
 * Finds a satellite able to read these disks, deploying one when there is none, and waits for it to
 * answer.
 *
 * All the disks go through the same satellite: its host must mount the datastore of each of them.
 *
 * @param {object} params
 * @param {import('@xen-orchestra/vmware-explorer/esxi.mjs').default} params.esxi
 * @param {ReadonlyArray<string>} params.fileNames - datastore paths of the disks, e.g.
 * `[datastore1] vm/vm.vmdk`, at least one
 * @param {(url: string | URL, options: object) => Promise<Response>} params.httpRequest - fetches the image
 * @param {SatelliteIdentity} params.identity
 * @param {string} [params.imageUrl] - vmdk descriptor of the image, only needed to deploy
 * @param {string} [params.network] - port group of a deployed satellite, only needed to deploy
 * @param {AbortSignal} [params.signal]
 * @param {string} params.sourceId - what tells this source from another one
 * @returns {Promise<Satellite>}
 */
export async function acquireSatellite({
  esxi,
  fileNames,
  httpRequest,
  identity,
  imageUrl,
  network,
  signal,
  sourceId,
}) {
  const hostIds = (await esxi.listHostsAbleToAttach(fileNames, { signal })).sort()
  if (hostIds.length === 0) {
    const error = new Error(`no host mounts the datastores of all these disks: ${fileNames.join(', ')}`)
    error.code = 'NO_SATELLITE_HOST'
    throw error
  }

  // two imports must not deploy, or start, the same satellite
  return withLock(sourceId, async () => {
    const vms = await esxi.search('VirtualMachine', ['config.annotation', 'runtime.host', 'runtime.powerState'])
    // a satellite of this XO, on a host which mounts the datastores of the disks
    const isCandidate = ({ 'config.annotation': annotation = '', 'runtime.host': hostId }) =>
      MARKER_RE.exec(annotation)?.[1] === identity.fingerprint && hostIds.includes(hostId?.$value ?? hostId)
    const candidateIds = Object.keys(vms)
      .filter(vmId => isCandidate(vms[vmId]))
      .sort()

    let vmId
    let isRunning = false
    if (candidateIds.length > 0) {
      vmId = candidateIds[nextSatellite++ % candidateIds.length]
      isRunning = vms[vmId]['runtime.powerState'] === 'poweredOn'
    } else {
      vmId = await deploySatellite({
        // the one of the first disk, which its host mounts
        dataStore: /^\[([^\]]+)\]/.exec(fileNames[0])[1],
        esxi,
        hostId: hostIds[0],
        httpRequest,
        identity,
        imageUrl,
        network,
        signal,
      })
    }
    if (!isRunning) {
      await esxi.powerOn(vmId, { signal })
    }

    const address = await esxi.waitForGuestAddress(vmId, { signal })
    await waitForSsh(identity, address, { signal })
    Task.info('reading the disks through a satellite', { address, satellite: vmId })
    return { address, lockKey: `${sourceId}/${vmId}`, vmId }
  })
}

/**
 * Attaches a disk to a satellite for as long as it is read.
 *
 * @param {object} params
 * @param {import('@xen-orchestra/vmware-explorer/esxi.mjs').default} params.esxi
 * @param {string} params.fileName - datastore path of the disk, e.g. `[datastore1] vm/vm.vmdk`
 * @param {SatelliteIdentity} params.identity
 * @param {Satellite} params.satellite
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<Disposable<object>>} the settings of an `NbdStdioClient` serving the disk
 */
export async function mountDiskOnSatellite({ esxi, fileName, identity, satellite, signal }) {
  const { address, lockKey, vmId } = satellite
  // a satellite has one reconfiguration at a time: two attachments would take the same slot
  const { deviceKey, unitNumber } = await withLock(lockKey, () => esxi.attachDisk(vmId, fileName, { signal }))

  return new Disposable(
    // without the signal: a disk is detached even from an aborted import. A failure must not fail an
    // import whose data is transferred, but a disk left attached stays locked on the source
    () =>
      withLock(lockKey, () => esxi.detachDisk(vmId, deviceKey)).catch(error => {
        warn('failed to detach a disk from its satellite', { deviceKey, error, fileName, satellite: vmId })
        Task.warning(`the disk ${fileName} is still attached to the satellite ${vmId}: ${error.message}`)
      }),
    {
      command: 'ssh',
      // the satellite serves the disk named by its unit number on its controller
      args: sshArgs(identity, address, [String(unitNumber)]),
      // it serves a single unnamed export
      exportname: '',
    }
  )
}
