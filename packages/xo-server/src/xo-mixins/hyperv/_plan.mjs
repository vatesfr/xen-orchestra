import { toSmbLocation } from '@xen-orchestra/hyperv-explorer'

const SUPPORTED_LOGICAL_SECTOR_SIZE = 512

/**
 * @param {string} code
 * @param {string} message
 * @param {object} context
 * @returns {Error & { code: string }}
 */
function refusal(code, message, context) {
  /** @type {Error & { code?: string }} */
  const error = new Error(message)
  error.code = code
  Object.assign(error, context)
  return error
}

/**
 * Throws when the VM cannot be imported, before anything is created on XCP-ng.
 *
 * @param {import('@xen-orchestra/hyperv-explorer').HypervVmMetadata} metadata
 * @throws {Error & { code: 'HYPERV_VM_SUSPENDED' | 'HYPERV_NO_DISK' | 'HYPERV_PASS_THROUGH_DISK' | 'HYPERV_UNREADABLE_DISK' | 'HYPERV_SHARED_DISK' | 'HYPERV_UNSUPPORTED_DISK_FORMAT' | 'HYPERV_UNSUPPORTED_SECTOR_SIZE' | 'HYPERV_CHAIN_ON_SEVERAL_SHARES' | 'HYPERV_FILE_OF_SEVERAL_DISKS' }}
 */
export function assertImportable(metadata) {
  const { disks, id: vmId, name, powerState, state } = metadata
  if (powerState === 'suspended') {
    throw refusal(
      'HYPERV_VM_SUSPENDED',
      `the VM ${name} is in the state ${state}: its memory state cannot be imported. Start it or shut it down, then run the import again`,
      { vmId, state }
    )
  }
  if (disks.length === 0) {
    throw refusal('HYPERV_NO_DISK', `the VM ${name} has no disk to import`, { vmId })
  }
  for (const disk of disks) {
    const { key } = disk
    const refuseDisk = (code, reason, context) =>
      refusal(code, `the disk ${key} of the VM ${name} cannot be imported: ${reason}`, { vmId, disk: key, ...context })

    if (disk.isPassThrough) {
      throw refuseDisk(
        'HYPERV_PASS_THROUGH_DISK',
        'it is a physical disk of the host attached to the VM (pass-through). Detach it from the VM, or copy it to a VHDX file'
      )
    }
    if (disk.error !== undefined) {
      throw refuseDisk('HYPERV_UNREADABLE_DISK', `the host cannot read its files: ${disk.error}`, {
        chainPaths: disk.chainPaths,
      })
    }
    if (disk.isShared) {
      throw refuseDisk('HYPERV_SHARED_DISK', 'it is shared with other VMs (shared VHDX or VHD set)')
    }
    if (disk.format !== 'vhdx') {
      throw refuseDisk(
        'HYPERV_UNSUPPORTED_DISK_FORMAT',
        `its format is ${disk.format}, only VHDX is supported. Convert it with Convert-VHD`,
        { format: disk.format }
      )
    }
    const { logicalSectorSize } = disk.chain[disk.chain.length - 1]
    if (logicalSectorSize !== SUPPORTED_LOGICAL_SECTOR_SIZE) {
      throw refuseDisk(
        'HYPERV_UNSUPPORTED_SECTOR_SIZE',
        `its logical sectors are ${logicalSectorSize} bytes, only ${SUPPORTED_LOGICAL_SECTOR_SIZE} bytes sectors are supported yet`,
        { logicalSectorSize }
      )
    }
    // a differencing file is read with its parents, which are looked for from its own directory, in the share
    // it is read from: any directory of this share, but no other share. Only the shares matter, not the host
    // the import connects to
    const shares = new Set(
      disk.chainPaths.map(path => {
        const { host, share } = toSmbLocation(path, '')
        return (host === '' ? `${share[0]}:` : `\\\\${host}\\${share}`).toLowerCase()
      })
    )
    if (shares.size > 1) {
      throw refuseDisk(
        'HYPERV_CHAIN_ON_SEVERAL_SHARES',
        `its files are on several volumes or shares (${[...shares].join(', ')}), a file can only be read with its parents on the same one. Move them to the same volume, or merge the disk into one file`,
        { chainPaths: disk.chainPaths }
      )
    }
  }

  // the VDI of a disk is found by the path of the file it has been read up to: two disks made from the same
  // parent would both find the VDI of the first one
  const keyByPath = new Map()
  for (const { chainPaths, key } of disks) {
    for (const path of chainPaths) {
      // the paths of Windows are case insensitive
      const id = path.toLowerCase()
      const otherKey = keyByPath.get(id)
      if (otherKey !== undefined) {
        throw refusal(
          'HYPERV_FILE_OF_SEVERAL_DISKS',
          `the disks ${otherKey} and ${key} of the VM ${name} cannot be imported: both are made from the file ${path}. Merge each of them into its own file`,
          { vmId, disks: [otherKey, key], path }
        )
      }
      keyByPath.set(id, key)
    }
  }
}

/**
 * @typedef {object} ChainFile a file of the chain of a disk, as the helpers of `vmware/_diskIdentity.mjs` read them
 * @property {string} diskPath Windows path of the file on the host
 * @property {number} capacity virtual size in bytes
 * @property {string} label label of the disk in the VM
 * @property {boolean} isAttached whether the VM is attached to this file, the last one of the chain: it changes
 *   whenever the VM runs, where the other ones are frozen by a checkpoint
 */

/**
 * What each pass of the import reads, by disk key, in the order the disks are attached (boot disk first).
 *
 * Hyper-V writes the attached file of the disks of a running VM: it can only be read once the VM is off.
 *
 * @param {import('@xen-orchestra/hyperv-explorer').HypervVmMetadata} metadata
 * @returns {{
 *   isRunning: boolean,
 *   chainsByKey: Record<string, ChainFile[]>,
 *   coldChainsByKey: Record<string, ChainFile[]>,
 *   chainsToCheck: Record<string, ChainFile[]>,
 * }}
 *   - `chainsByKey`: base file first, attached file last
 *   - `coldChainsByKey`: what the first pass reads, i.e. without the attached file when the VM runs
 *   - `chainsToCheck`: what creates the VBD of each disk, i.e. the whole chain where the cold one is empty
 */
export function planPasses(metadata) {
  const isRunning = metadata.powerState !== 'poweredOff'
  const chainsByKey = {}
  const coldChainsByKey = {}
  const chainsToCheck = {}
  for (const { chain: files, key, label } of metadata.disks) {
    const chain = files.map((file, index) => ({
      diskPath: file.path,
      capacity: file.size,
      label,
      isAttached: index === files.length - 1,
    }))
    const coldChain = isRunning ? chain.slice(0, -1) : chain
    chainsByKey[key] = chain
    coldChainsByKey[key] = coldChain
    chainsToCheck[key] = coldChain.length === 0 ? chain : coldChain
  }
  return { isRunning, chainsByKey, coldChainsByKey, chainsToCheck }
}

/**
 * What the pass which completes an import reads: every file of every chain, the source being off.
 *
 * It is planned from a metadata read once the source is off, not from the one the first pass was planned from:
 * a checkpoint taken, or a disk attached, since then would otherwise be left out without anybody knowing.
 *
 * @param {import('@xen-orchestra/hyperv-explorer').HypervVmMetadata} metadata as read once the source is off
 * @returns {Record<string, ChainFile[]>} the chains by disk key, base file first, attached file last
 * @throws {Error & { code: string }} `HYPERV_SOURCE_NOT_OFF`, or what `assertImportable` throws
 */
export function planFinalPass(metadata) {
  assertImportable(metadata)
  if (metadata.powerState !== 'poweredOff') {
    throw refusal(
      'HYPERV_SOURCE_NOT_OFF',
      `the VM ${metadata.name} is in the state ${metadata.state}: its disks can only be read completely while it is off. Shut it down, then run the import again`,
      { vmId: metadata.id, state: metadata.state }
    )
  }
  return planPasses(metadata).chainsByKey
}

/**
 * Throws when the source is not what it was when the pass reading its attached files was planned: Hyper-V
 * writes these files as soon as the VM is started, what has been read of them cannot be trusted.
 *
 * A VM started then stopped again while it was read is not detected.
 *
 * @param {import('@xen-orchestra/hyperv-explorer').HypervVmMetadata} metadata what the pass was planned from
 * @param {import('@xen-orchestra/hyperv-explorer').HypervVmMetadata} currentMetadata read once the pass is done
 * @throws {Error & { code: 'HYPERV_SOURCE_CHANGED' }}
 */
export function assertSourceUnchanged(metadata, currentMetadata) {
  const { id: vmId, name } = metadata
  const advice =
    'what has been imported cannot be trusted. Shut the VM down and leave it as it is, then run the import again'
  if (currentMetadata.powerState !== 'poweredOff') {
    throw refusal(
      'HYPERV_SOURCE_CHANGED',
      `the VM ${name} has been started while its disks were read (state ${currentMetadata.state}): ${advice}`,
      { vmId, state: currentMetadata.state }
    )
  }
  for (const { chainPaths, key } of metadata.disks) {
    const attachedPath = chainPaths[chainPaths.length - 1]
    const currentAttachedPath = currentMetadata.disks.find(disk => disk.key === key)?.chainPaths.at(-1)
    if (currentAttachedPath !== attachedPath) {
      throw refusal(
        'HYPERV_SOURCE_CHANGED',
        `the disk ${key} of the VM ${name} has changed while it was read (it was attached to ${attachedPath}, it is ${currentAttachedPath === undefined ? 'no longer in the VM' : `now attached to ${currentAttachedPath}`}): ${advice}`,
        { vmId, disk: key, attachedPath, currentAttachedPath }
      )
    }
  }
}
