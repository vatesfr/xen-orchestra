import { setTimeout as sleep } from 'node:timers/promises'

import { createLogger } from '@xen-orchestra/log'

import { HypervError, runScript } from './powershell.mjs'
import {
  CREATE_CHECKPOINT,
  GET_INVENTORY,
  GET_VM_METADATA,
  GET_VM_STATE,
  REQUEST_SHUTDOWN,
  TURN_OFF,
} from './scripts.mjs'
import type {
  HypervCheckpoint,
  HypervCreatedCheckpoint,
  HypervDiskFormat,
  HypervInventory,
  HypervPowerState,
  HypervSwitch,
  HypervVhdFile,
  HypervVm,
  HypervVmDisk,
  HypervVmDiskMetadata,
  HypervVmMetadata,
  HypervVmNic,
  PowerShellHost,
} from './types.mjs'

const { info, warn } = createLogger('xo:hyperv-explorer')

// what the scripts output: `null` where the public types have an optional property

type RawVhdFile = Omit<HypervVhdFile, 'parentPath'> & { parentPath: string | null; vhdFormat: string }

type RawDisk = {
  key: string
  label: string
  controllerType: string
  controllerNumber: number
  controllerLocation: number
  isPassThrough: boolean
  isShared: boolean
  /** from the attached file up to the base */
  chain: RawVhdFile[]
  failedPath: string | null
  error: string | null
}

type RawNic = {
  key: string
  label: string
  macAddress: string
  isDynamicMac: boolean
  switchId: string | null
  switchName: string | null
  vlan: number | null
  ipAddresses: string[]
}

type RawCheckpoint = Omit<HypervCheckpoint, 'parentCheckpointId'> & { parentCheckpointId: string | null }

type RawVm = {
  id: string
  name: string
  notes: string
  state: string
  generation: 1 | 2
  secureBoot: boolean
  cpus: number
  memory: number
  currentCheckpointId: string | null
  bootDiskKey: string | null
  disks: RawDisk[]
  nics: RawNic[]
  checkpoints: RawCheckpoint[]
}

type RawInventory = {
  host: { computerName: string; caption: string; version: string; build: string; clusterName: string | null }
  switches: HypervSwitch[]
  vms: RawVm[]
}

// ConvertTo-Json of Windows PowerShell 5.1 may unwrap an array of a single element
function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) {
    return []
  }
  return Array.isArray(value) ? value : [value]
}

const DISK_FORMATS: Readonly<Record<string, HypervDiskFormat>> = { VHD: 'vhd', VHDX: 'vhdx', VHDSet: 'vhdset' }

const POWERED_OFF_STATES: ReadonlySet<string> = new Set(['Off', 'OffCritical'])
// the VM does not run but keeps a memory state
const SUSPENDED_STATES: ReadonlySet<string> = new Set([
  'Saved',
  'SavedCritical',
  'FastSaved',
  'FastSavedCritical',
  'Paused',
  'PausedCritical',
])

function toPowerState(state: string): HypervPowerState {
  if (POWERED_OFF_STATES.has(state)) {
    return 'poweredOff'
  }
  return SUSPENDED_STATES.has(state) ? 'suspended' : 'poweredOn'
}

function toVhdFile(raw: RawVhdFile): HypervVhdFile {
  return {
    path: raw.path,
    parentPath: raw.parentPath ?? undefined,
    vhdType: raw.vhdType,
    fileSize: raw.fileSize,
    size: raw.size,
    blockSize: raw.blockSize,
    logicalSectorSize: raw.logicalSectorSize,
    physicalSectorSize: raw.physicalSectorSize,
    diskIdentifier: raw.diskIdentifier,
  }
}

function toDisk(raw: RawDisk): HypervVmDisk {
  const rawChain = asArray(raw.chain)
  const attachedFile = rawChain.at(0)
  const chainPaths = rawChain.map(file => file.path).reverse()
  if (raw.failedPath !== null) {
    chainPaths.unshift(raw.failedPath)
  }
  return {
    key: raw.key,
    label: raw.label,
    controllerType: raw.controllerType,
    controllerNumber: raw.controllerNumber,
    controllerLocation: raw.controllerLocation,
    capacity: attachedFile?.size,
    chainPaths,
    format: attachedFile === undefined ? undefined : DISK_FORMATS[attachedFile.vhdFormat],
    isPassThrough: raw.isPassThrough,
    isShared: raw.isShared,
    error: raw.error ?? undefined,
  }
}

function toDiskMetadata(raw: RawDisk): HypervVmDiskMetadata {
  return { ...toDisk(raw), chain: asArray(raw.chain).map(toVhdFile).reverse() }
}

const CONTROLLER_TYPE_RANKS: Readonly<Record<string, number>> = { IDE: 0, SCSI: 1 }

// the importer attaches the disks in this order: the boot disk must come first
function compareDisks(bootDiskKey: string | null) {
  return (a: HypervVmDisk, b: HypervVmDisk): number =>
    Number(b.key === bootDiskKey) - Number(a.key === bootDiskKey) ||
    (CONTROLLER_TYPE_RANKS[a.controllerType] ?? 2) - (CONTROLLER_TYPE_RANKS[b.controllerType] ?? 2) ||
    a.controllerNumber - b.controllerNumber ||
    a.controllerLocation - b.controllerLocation
}

function toNic(raw: RawNic): HypervVmNic {
  // `00155D014201`, all zeros as long as a dynamic address has not been assigned
  const macAddress = /^0*$/.test(raw.macAddress)
    ? undefined
    : raw.macAddress
        .toLowerCase()
        .match(/[0-9a-f]{2}/g)
        ?.join(':')
  return {
    key: raw.key,
    label: raw.label,
    macAddress,
    isDynamicMac: raw.isDynamicMac,
    switchId: raw.switchId ?? undefined,
    switchName: raw.switchName ?? undefined,
    vlan: raw.vlan ?? undefined,
    ipAddresses: asArray(raw.ipAddresses),
  }
}

function toVm(raw: RawVm): HypervVm {
  return {
    id: raw.id,
    name: raw.name,
    notes: raw.notes,
    state: raw.state,
    powerState: toPowerState(raw.state),
    generation: raw.generation,
    firmware: raw.generation === 1 ? 'bios' : 'uefi',
    secureBoot: raw.secureBoot,
    cpus: raw.cpus,
    memory: raw.memory,
    checkpointCount: asArray(raw.checkpoints).length,
    currentCheckpointId: raw.currentCheckpointId ?? undefined,
    // a generation 1 VM boots from its first IDE disk, which the order of the controllers puts first
    disks: asArray(raw.disks).map(toDisk).sort(compareDisks(raw.bootDiskKey)),
    nics: asArray(raw.nics).map(toNic),
  }
}

function toVmMetadata(raw: RawVm): HypervVmMetadata {
  return {
    ...toVm(raw),
    disks: asArray(raw.disks).map(toDiskMetadata).sort(compareDisks(raw.bootDiskKey)),
    checkpoints: asArray(raw.checkpoints).map(checkpoint => ({
      ...checkpoint,
      parentCheckpointId: checkpoint.parentCheckpointId ?? undefined,
    })),
  }
}

export type CallOptions = { readonly signal?: AbortSignal }

export type ShutdownOptions = CallOptions & {
  /** in ms, how long the guest is given to shut down */
  readonly timeout?: number
  /** in ms, between two reads of the state of the VM */
  readonly pollInterval?: number
}

export class HypervExplorer {
  readonly #powerShell: PowerShellHost

  constructor({ powerShell }: { readonly powerShell: PowerShellHost }) {
    this.#powerShell = powerShell
  }

  /** The host, its virtual switches and its own VMs (not the ones of the other nodes of its cluster). */
  async getInventory({ signal }: CallOptions = {}): Promise<HypervInventory> {
    const raw = (await runScript(this.#powerShell, GET_INVENTORY, {}, { signal })) as RawInventory
    const { clusterName, ...host } = raw.host
    return {
      host: { ...host, isClusterNode: clusterName !== null, clusterName: clusterName ?? undefined },
      switches: asArray(raw.switches),
      vms: asArray(raw.vms).map(toVm),
    }
  }

  /** @throws {HypervError} `VM_NOT_FOUND` */
  async getVmMetadata(vmId: string, { signal }: CallOptions = {}): Promise<HypervVmMetadata> {
    return toVmMetadata((await runScript(this.#powerShell, GET_VM_METADATA, { vmId }, { signal })) as RawVm)
  }

  /**
   * Takes a checkpoint of the type the VM is configured with: the disks of a running VM can then be read
   * up to the files this checkpoint froze.
   *
   * @throws {HypervError} `VM_NOT_FOUND`
   */
  async createCheckpoint(vmId: string, name: string, { signal }: CallOptions = {}): Promise<HypervCreatedCheckpoint> {
    return (await runScript(this.#powerShell, CREATE_CHECKPOINT, { vmId, name }, { signal })) as HypervCreatedCheckpoint
  }

  /**
   * Shuts the guest down cleanly through the integration services, and waits for the VM to be off.
   *
   * The VM is turned off (it loses power) when the shutdown service does not run in the guest, or when the
   * guest is not off within `timeout`.
   *
   * @returns how the VM was stopped
   * @throws {HypervError} `VM_NOT_FOUND`
   */
  async shutdownVm(
    vmId: string,
    { signal, timeout = 10 * 60e3, pollInterval = 5e3 }: ShutdownOptions = {}
  ): Promise<'shutdown' | 'turnOff'> {
    const request = await runScript(this.#powerShell, REQUEST_SHUTDOWN, { vmId }, { signal })
    if (request === 'off') {
      return 'shutdown'
    }
    if (request === 'requested') {
      if (await this.#waitOff(vmId, { signal, timeout, pollInterval })) {
        return 'shutdown'
      }
      warn('the guest did not shut down, turning the VM off', { timeout, vmId })
    } else {
      info('the shutdown integration service does not run, turning the VM off', { vmId })
    }

    // the guest may have completed its shut down since the last read of the state
    const turnOff = await runScript(this.#powerShell, TURN_OFF, { vmId }, { signal })
    return turnOff === 'off' ? 'shutdown' : 'turnOff'
  }

  async #waitOff(
    vmId: string,
    { signal, timeout, pollInterval }: Required<Omit<ShutdownOptions, 'signal'>> & CallOptions
  ): Promise<boolean> {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      await sleep(pollInterval, undefined, { signal })
      try {
        if ((await runScript(this.#powerShell, GET_VM_STATE, { vmId }, { signal })) === 'Off') {
          return true
        }
      } catch (error) {
        signal?.throwIfAborted()
        if (error instanceof HypervError && error.code === 'VM_NOT_FOUND') {
          throw error
        }
        // the guest keeps shutting down on the host: a failed read must not end in turning off a guest
        // which is about to be off
        warn('failed to read the state of a VM, will poll again', { error, vmId })
      }
    }
    return false
  }
}
