// A satellite is a VM of the VMware infrastructure the disks of the VMs to import are attached to,
// read-only: XO reads them over NBD, through an SSH session on the satellite. Its image and what it
// expects are those of `@xen-orchestra/v2v-satellite`.
//
// XO keeps no record of its satellites: one is a VM whose annotation carries the fingerprint of the
// SSH keys of this XO.

import { AsyncResource } from 'node:async_hooks'
import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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

// the name the host certificate of every satellite is issued for, and checked against whatever its
// address
const HOST_KEY_ALIAS = 'xo-satellite'

const MARKER_RE = /^xo-satellite:(\S+)$/m

/**
 * The SSH keys of this XO for its satellites, and the files the `ssh` client reads them from.
 *
 * @typedef {object} SatelliteIdentity
 * @property {string} authorizedKey - public key XO logs in with, the only one a satellite accepts
 * @property {string} caKeyFile - private key of the authority signing the host key of each satellite
 * @property {string} dir
 * @property {string} fingerprint - of the two public keys: what tells a satellite of this XO
 * @property {string} identityFile - private key XO logs in with
 * @property {string} knownHostsFile - trusts the host certificates signed by the authority
 */

/**
 * The host key of one satellite, and its certificate.
 *
 * @typedef {object} HostKey
 * @property {string} certificate
 * @property {string} privateKey
 * @property {string} publicKey
 */

/**
 * A satellite to read the disks through: it exists, and may have to be powered on.
 *
 * @typedef {object} ExistingSatellite
 * @property {string} vmId
 * @property {boolean} isRunning
 */

/**
 * No satellite can read the disks: one has to be deployed on this host.
 *
 * @typedef {object} SatelliteToDeploy
 * @property {string} hostId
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
  // a call which waited is run by the one which frees its place, in the context of that one: bound,
  // its tasks stay those of its own import
  return lock(AsyncResource.bind(fn))
}

// when several satellites can read the disks of a VM, each import takes the next one
let nextSatellite = 0

// how many imports read a disk through a satellite: they share its attachment, which the last one
// to be done with it detaches
const readersByMount = new Map()

// a host which is disconnected, or in maintenance, runs no satellite
const isUsableHost = ({
  'runtime.connectionState': connectionState,
  'runtime.inMaintenanceMode': inMaintenanceMode,
} = {}) => connectionState === 'connected' && String(inMaintenanceMode) !== 'true'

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
  const caKeyFile = join(dir, 'ca_ed25519')
  for (const file of [identityFile, caKeyFile]) {
    const exists = await access(file).then(
      () => true,
      () => false
    )
    if (!exists) {
      await execFileAsync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', HOST_KEY_ALIAS, '-f', file])
    }
  }

  const [authorizedKey, caPublicKey] = await Promise.all([
    readFile(identityFile + '.pub', 'utf8'),
    readFile(caKeyFile + '.pub', 'utf8'),
  ])
  const knownHostsFile = join(dir, 'known_hosts')
  await writeFile(knownHostsFile, `@cert-authority ${HOST_KEY_ALIAS} ${caPublicKey}`)

  return {
    authorizedKey: authorizedKey.trim(),
    caKeyFile,
    dir,
    fingerprint: createHash('sha256').update(authorizedKey).update(caPublicKey).digest('hex').slice(0, 16),
    identityFile,
    knownHostsFile,
  }
}

/**
 * Generates the host key of a satellite, and its certificate signed by the authority of this XO.
 *
 * Each satellite has its own: the private key sits in the configuration of its VM, where whoever
 * reads it can only impersonate this satellite. The certificate does not expire.
 *
 * @param {SatelliteIdentity} identity
 * @param {string} name - of the satellite, to tell its certificate from the others
 * @returns {Promise<HostKey>}
 */
async function createHostKey({ caKeyFile, dir }, name) {
  // next to the keys of XO, out of reach of the other users of the machine
  const tmpDir = await mkdtemp(join(dir, 'host-'))
  try {
    const keyFile = join(tmpDir, 'ssh_host_ed25519_key')
    await execFileAsync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', keyFile])
    await execFileAsync('ssh-keygen', ['-q', '-s', caKeyFile, '-h', '-I', name, '-n', HOST_KEY_ALIAS, keyFile + '.pub'])
    const [privateKey, publicKey, certificate] = await Promise.all([
      readFile(keyFile, 'utf8'),
      readFile(keyFile + '.pub', 'utf8'),
      readFile(keyFile + '-cert.pub', 'utf8'),
    ])
    return { certificate: certificate.trim(), privateKey, publicKey: publicKey.trim() }
  } finally {
    await rm(tmpDir, { force: true, recursive: true })
  }
}

/**
 * The cloud-init user data of a satellite: the key XO logs in with, and the host key the satellite
 * shows, certified by XO.
 *
 * @param {SatelliteIdentity} identity
 * @param {HostKey} hostKey
 * @returns {string}
 */
export function buildSatelliteUserData({ authorizedKey }, { certificate, privateKey, publicKey }) {
  // JSON is YAML
  return `#cloud-config\n${JSON.stringify({
    ssh_authorized_keys: [authorizedKey],
    ssh_keys: { ed25519_private: privateKey, ed25519_public: publicKey, ed25519_certificate: certificate },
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
    // only a host certificate signed by the authority of this XO is accepted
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
      const sshError = new Error(`the satellite ${address} does not answer on SSH: ${error?.stderr || error?.message}`)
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

  // never the name of another one: a satellite keeps its name, and its folder, when vSphere moves it
  // to another host, and one may then have to be deployed where it was
  const name = `xo-v2v-satellite-${identity.fingerprint.slice(0, 8)}-${randomBytes(3).toString('hex')}`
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
    const hostKey = await createHostKey(identity, name)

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
          'guestinfo.userdata': Buffer.from(buildSatelliteUserData(identity, hostKey)).toString('base64'),
          'guestinfo.userdata.encoding': 'base64',
        },
      },
      { signal }
    )
  })
}

/**
 * @param {ExistingSatellite | SatelliteToDeploy} choice
 * @returns {choice is ExistingSatellite}
 */
const isExistingSatellite = choice => choice.vmId !== undefined

/**
 * Chooses the satellite the disks of an import are read through: one of this XO, running on a host
 * which mounts their datastores and is connected and out of maintenance. When there are several,
 * `turn` tells which one, so that successive imports spread over them. When there is none, the host
 * to deploy one on.
 *
 * @param {object} params
 * @param {ReadonlyArray<string>} params.fileNames - datastore paths of the disks, for the errors
 * @param {string} params.fingerprint - of the keys of this XO, see {@link getSatelliteIdentity}
 * @param {Record<string, object>} params.hosts - `runtime.connectionState` and
 * `runtime.inMaintenanceMode` of the hosts, by id
 * @param {ReadonlyArray<string>} params.mountingHostIds - the hosts which mount the datastores of all
 * the disks
 * @param {number} params.turn
 * @param {Record<string, object>} params.vms - `config.annotation`, `runtime.host` and
 * `runtime.powerState` of the VMs, by id
 * @returns {ExistingSatellite | SatelliteToDeploy}
 */
export function chooseSatellite({ fileNames, fingerprint, hosts, mountingHostIds, turn, vms }) {
  if (mountingHostIds.length === 0) {
    const error = new Error(`no host mounts the datastores of all these disks: ${fileNames.join(', ')}`)
    error.code = 'NO_SATELLITE_HOST'
    throw error
  }
  const hostIds = mountingHostIds.filter(hostId => isUsableHost(hosts[hostId])).sort()
  if (hostIds.length === 0) {
    const error = new Error(
      `the hosts mounting the datastores of these disks are disconnected or in maintenance: ${mountingHostIds.join(', ')}`
    )
    error.code = 'NO_SATELLITE_HOST'
    throw error
  }

  const isCandidate = ({ 'config.annotation': annotation = '', 'runtime.host': hostId }) =>
    MARKER_RE.exec(annotation)?.[1] === fingerprint && hostIds.includes(hostId?.$value ?? hostId)
  const candidateIds = Object.keys(vms)
    .filter(vmId => isCandidate(vms[vmId]))
    .sort()
  if (candidateIds.length === 0) {
    return { hostId: hostIds[0] }
  }
  const vmId = candidateIds[turn % candidateIds.length]
  return { vmId, isRunning: vms[vmId]['runtime.powerState'] === 'poweredOn' }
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
  const mountingHostIds = await esxi.listHostsAbleToAttach(fileNames, { signal })
  const hosts = await esxi.search('HostSystem', ['runtime.connectionState', 'runtime.inMaintenanceMode'])

  // two imports must not deploy, or start, the same satellite
  const vmId = await withLock(sourceId, async () => {
    const vms = await esxi.search('VirtualMachine', ['config.annotation', 'runtime.host', 'runtime.powerState'])
    const choice = chooseSatellite({
      fileNames,
      fingerprint: identity.fingerprint,
      hosts,
      mountingHostIds,
      turn: nextSatellite++,
      vms,
    })

    let vmId
    let isRunning = false
    if (isExistingSatellite(choice)) {
      ;({ vmId, isRunning } = choice)
    } else {
      vmId = await deploySatellite({
        // the one of the first disk, which its host mounts
        dataStore: /^\[([^\]]+)\]/.exec(fileNames[0])[1],
        esxi,
        hostId: choice.hostId,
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
    return vmId
  })

  // out of the lock: the imports waiting for a satellite which does not answer give up together,
  // instead of each one waiting in its turn
  const address = await esxi.waitForGuestAddress(vmId, { signal })
  await waitForSsh(identity, address, { signal })
  Task.info('reading the disks through a satellite', { address, satellite: vmId })
  return { address, lockKey: `${sourceId}/${vmId}`, vmId }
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
  const mountKey = `${lockKey}/${fileName}`
  // a satellite has one reconfiguration at a time: two attachments would take the same slot
  const { deviceKey, unitNumber } = await withLock(lockKey, async () => {
    // a disk which is already attached is not attached again: its readers share the attachment
    const slot = await esxi.attachDisk(vmId, fileName, { signal })
    readersByMount.set(mountKey, (readersByMount.get(mountKey) ?? 0) + 1)
    return slot
  })

  return new Disposable(
    // without the signal: a disk is detached even from an aborted import. A failure must not fail an
    // import whose data is transferred, but a disk left attached stays locked on the source
    () =>
      withLock(lockKey, async () => {
        const otherReaders = readersByMount.get(mountKey) - 1
        if (otherReaders > 0) {
          // another import still reads it
          readersByMount.set(mountKey, otherReaders)
          return
        }
        readersByMount.delete(mountKey)
        await esxi.detachDisk(vmId, deviceKey)
      }).catch(error => {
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
